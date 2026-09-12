import { Request, Response } from "express";
import * as usersService from "./users.service";
import {
  confirmUploadSchema,
  presignUploadSchema,
  submitIdVerificationSchema,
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

export async function submitIdVerificationHandler(req: Request, res: Response) {
  const body = submitIdVerificationSchema.parse(req.body);
  const result = await usersService.submitIdVerification(req.userId!, body);
  res.json(result);
}

export async function getIdVerificationStatusHandler(req: Request, res: Response) {
  const result = await usersService.getIdVerificationStatus(req.userId!);
  res.json(result);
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
  const profile = await usersService.getPublicProfile(req.params.id);
  res.json(profile);
}
