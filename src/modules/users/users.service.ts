import { Prisma } from "@prisma/client";
import { db } from "../../db/client";
import { AppError } from "../../middleware/errorHandler";
import { getPresignedUploadUrl, UploadFolder } from "../../lib/r2";
import { getVerificationConfig, interpretVerificationStatus, MetamapWebhookPayload } from "../../lib/metamap";
import { createNotification } from "../notifications/notifications.service";
import { isAdult, MINIMUM_AGE } from "../../lib/age";
import { haveBothRevealed } from "../matches/reveal";
import { deriveHeadlineAndTags, QUIZ_QUESTIONS, scoreQuiz } from "./quiz";

export async function getMyProfile(userId: string) {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError("User not found.", 404);

  // Never return passwordHash, otpCodeHash, or refreshTokenHash — this is
  // the one place that shapes what "my profile" looks like to the frontend.
  const { passwordHash, otpCodeHash, refreshTokenHash, ...safe } = user;
  return safe;
}

export async function updateProfile(userId: string, data: Prisma.UserUpdateInput) {
  if (data.dateOfBirth instanceof Date) {
    if (!isAdult(data.dateOfBirth)) {
      throw new AppError(`You must be ${MINIMUM_AGE} or older to use Gehtta.`, 400);
    }

    // Changing your age after the ID check would make the check meaningless.
    const current = await db.user.findUnique({ where: { id: userId } });
    if (
      current?.idVerificationStatus === "VERIFIED" &&
      current.dateOfBirth &&
      current.dateOfBirth.getTime() !== data.dateOfBirth.getTime()
    ) {
      throw new AppError("Your date of birth can't be changed after your ID is verified.", 409);
    }
  }

  try {
    const user = await db.user.update({ where: { id: userId }, data });
    const { passwordHash, otpCodeHash, refreshTokenHash, ...safe } = user;
    return safe;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new AppError("That secret name is already taken.", 409);
    }
    throw err;
  }
}

export async function submitQuiz(userId: string, answers: Record<string, string>) {
  const answeredCount = Object.keys(answers).length;
  if (answeredCount < QUIZ_QUESTIONS.length) {
    throw new AppError(
      `Please answer all ${QUIZ_QUESTIONS.length} questions (only ${answeredCount} received).`,
      400
    );
  }

  let scores;
  try {
    scores = scoreQuiz(answers);
  } catch (err) {
    throw new AppError(err instanceof Error ? err.message : "Invalid quiz answers.", 400);
  }

  const { headline, tags } = deriveHeadlineAndTags(scores);

  await db.user.update({
    where: { id: userId },
    data: {
      compatibilityAnswers: answers,
      compatibilityScores: scores as unknown as Prisma.InputJsonValue,
      compatibilityTags: tags,
    },
  });

  return { headline, tags };
}

export async function getCompatibilityResult(userId: string) {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user || !user.compatibilityScores) {
    throw new AppError("Quiz not completed yet.", 404);
  }

  const scores = user.compatibilityScores as Record<string, number>;
  const { headline, tags } = deriveHeadlineAndTags(scores as any);
  return { headline, tags };
}

/**
 * Starts a MetaMap verification. Unlike Smile ID's old synchronous flow,
 * this doesn't verify anything itself — it just marks the job as PENDING
 * and hands back the config the frontend needs to launch MetaMap's SDK
 * widget, which does the actual document/selfie capture. The real result
 * arrives later via handleMetamapWebhook, below.
 */
export async function startIdVerification(userId: string) {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError("User not found.", 404);
  if (user.idVerificationStatus === "VERIFIED") {
    throw new AppError("Your ID is already verified.", 409);
  }

  await db.$transaction([
    db.user.update({ where: { id: userId }, data: { idVerificationStatus: "PENDING" } }),
    db.idVerificationJob.create({ data: { userId, status: "PENDING" } }),
  ]);

  return getVerificationConfig(userId);
}

/**
 * Called by the webhook route once MetaMap finishes processing a
 * verification (seconds to minutes later, sometimes longer if it needs
 * manual review). Matches the result back to a user via the metadata
 * that was attached when the verification started.
 */
export async function handleMetamapWebhook(payload: MetamapWebhookPayload) {
  const userId = payload.metadata?.userId;
  if (!userId) {
    console.error("MetaMap webhook missing metadata.userId — can't match to a user:", payload);
    return;
  }

  const status = interpretVerificationStatus(payload);

  const job = await db.idVerificationJob.findFirst({
    where: { userId, status: "PENDING" },
    orderBy: { createdAt: "desc" },
  });

  await db.$transaction([
    db.user.update({ where: { id: userId }, data: { idVerificationStatus: status } }),
    ...(job
      ? [
          db.idVerificationJob.update({
            where: { id: job.id },
            data: {
              status,
              providerJobId: payload.verification?.id,
              resultJson: payload as unknown as Prisma.InputJsonValue,
            },
          }),
        ]
      : []),
  ]);

  if (status !== "PENDING") {
    await createNotification({
      userId,
      type: "GENERAL",
      title: status === "VERIFIED" ? "ID verified" : "ID verification needs another look",
      body:
        status === "VERIFIED"
          ? "Your ID has been verified. You're all set to continue."
          : "We couldn't verify your ID automatically. Please try again or contact support.",
    });
  }
}

export async function getIdVerificationStatus(userId: string) {
  const user = await db.user.findUnique({ where: { id: userId } });
  return { status: user?.idVerificationStatus ?? "UNSUBMITTED" };
}

export async function getUploadUrl(userId: string, folder: UploadFolder, fileExtension: string) {
  return getPresignedUploadUrl(folder, userId, fileExtension);
}

export async function confirmUpload(
  userId: string,
  folder: "profile-photos" | "voice-intros",
  publicUrl: string
) {
  const field = folder === "profile-photos" ? "profilePhotoUrl" : "voiceIntroUrl";
  await db.user.update({ where: { id: userId }, data: { [field]: publicUrl } });
  return { [field]: publicUrl };
}

/**
 * What OTHER users are allowed to see: no email, no real name, nothing private.
 * The photo is only filled in once both people have chosen to reveal.
 */
export async function getPublicProfile(viewerId: string, userId: string) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      secretName: true,
      bio: true,
      traits: true,
      profilePhotoUrl: true,
      voiceIntroUrl: true,
      gender: true,
      compatibilityTags: true,
    },
  });
  if (!user) throw new AppError("User not found.", 404);

  const canSeePhoto = viewerId === userId || (await haveBothRevealed(viewerId, userId));
  return { ...user, profilePhotoUrl: canSeePhoto ? user.profilePhotoUrl : null };
}
