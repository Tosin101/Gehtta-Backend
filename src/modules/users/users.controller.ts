import { Request, Response } from "express";
import * as usersService from "./users.service";
import { verifyWebhookSignature } from "../../lib/metamap";
import { AppError } from "../../middleware/errorHandler";
import {
  confirmUploadSchema,
  presignUploadSchema,
  submitQuizSchema,
  updateProfileSchema,
} from "./users.types";

export async function getMyProfileHandler(req: Request, res: Response) {
  const profile = await usersService.getMyProfile(req.userId!);
  res.json(profile);
}

export async function updateProfileHandler(req: Request, res: Response) {
  const body = updateProfileSchema.parse(req.body);
  const { dateOfBirth, ...rest } = body;

  const profile = await usersService.updateProfile(req.userId!, {
    ...rest,
    ...(dateOfBirth ? { dateOfBirth: new Date(dateOfBirth) } : {}),
  });
  res.json(profile);
}

export async function submitQuizHandler(req: Request, res: Response) {
  const { answers } = submitQuizSchema.parse(req.body);
  const result = await usersService.submitQuiz(req.userId!, answers);
  res.json(result);
}

export async function getCompatibilityResultHandler(req: Request, res: Response) {
  const result = await usersService.getCompatibilityResult(req.userId!);
  res.json(result);
}

export async function startIdVerificationHandler(req: Request, res: Response) {
  const config = await usersService.startIdVerification(req.userId!);
  res.json(config);
}

export async function getIdVerificationStatusHandler(req: Request, res: Response) {
  const result = await usersService.getIdVerificationStatus(req.userId!);
  res.json(result);
}

/**
 * MetaMap calls this directly — no auth header, no userId, same pattern
 * as the Paystack webhook. Trust comes entirely from the signature check.
 */
export async function metamapWebhookHandler(req: Request, res: Response) {
  const signature = req.headers["x-signature"] as string | undefined;

  if (!req.rawBody || !verifyWebhookSignature(req.rawBody, signature)) {
    throw new AppError("Invalid signature.", 401);
  }

  await usersService.handleMetamapWebhook(req.body);

  // Respond fast with 200 regardless of internal outcome — MetaMap retries
  // on non-2xx, and any real processing error is already logged/handled
  // inside handleMetamapWebhook.
  res.sendStatus(200);
}

export async function getUploadUrlHandler(req: Request, res: Response) {
  const { folder, fileExtension } = presignUploadSchema.parse(req.body);
  const result = await usersService.getUploadUrl(req.userId!, folder, fileExtension);
  res.json(result);
}

export async function confirmUploadHandler(req: Request, res: Response) {
  const { folder, publicUrl } = confirmUploadSchema.parse(req.body);
  const result = await usersService.confirmUpload(req.userId!, folder, publicUrl);
  res.json(result);
}

export async function getPublicProfileHandler(req: Request, res: Response) {
  const profile = await usersService.getPublicProfile(req.userId!, req.params.id);
  res.json(profile);
}
