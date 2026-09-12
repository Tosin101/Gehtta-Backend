import { Prisma } from "@prisma/client";
import { db } from "../../db/client";
import { AppError } from "../../middleware/errorHandler";
import { getPresignedUploadUrl, UploadFolder } from "../../lib/r2";
import { verifyIdEnhancedKyc } from "../../lib/smileId";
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

export async function submitIdVerification(
  userId: string,
  input: {
    firstName: string;
    lastName: string;
    dateOfBirth: string;
    idType: string;
    idNumber: string;
  }
) {
  const jobId = `gehtta-${userId}-${Date.now()}`;

  await db.user.update({
    where: { id: userId },
    data: { idVerificationStatus: "PENDING" },
  });

  const job = await db.idVerificationJob.create({
    data: { userId, providerJobId: jobId, status: "PENDING" },
  });

  try {
    const result = await verifyIdEnhancedKyc({ jobId, userId, ...input });

    // Smile ID's result codes vary by product — "1012" is their documented
    // "match" code family for Enhanced KYC at the time this was written.
    // Double check this against current Smile ID docs before going live —
    // result code meanings do get revised.
    const isMatch = result.resultCode?.startsWith("1");
    const status = isMatch ? "VERIFIED" : "FAILED";

    await db.$transaction([
      db.idVerificationJob.update({
        where: { id: job.id },
        data: { status, resultJson: result.raw as Prisma.InputJsonValue },
      }),
      db.user.update({ where: { id: userId }, data: { idVerificationStatus: status } }),
    ]);

    if (!isMatch) {
      throw new AppError(
        "The name on this document doesn't match your profile details.",
        422
      );
    }

    return { status, resultText: result.resultText };
  } catch (err) {
    if (err instanceof AppError) throw err;

    await db.$transaction([
      db.idVerificationJob.update({ where: { id: job.id }, data: { status: "FAILED" } }),
      db.user.update({ where: { id: userId }, data: { idVerificationStatus: "FAILED" } }),
    ]);
    throw new AppError("ID verification failed. Please try again.", 502);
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

/** What OTHER users are allowed to see — no email, no real name, nothing private. */
export async function getPublicProfile(userId: string) {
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
  return user;
}
