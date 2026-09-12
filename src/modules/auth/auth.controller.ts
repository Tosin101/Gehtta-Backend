import { Request, Response } from "express";
import * as authService from "./auth.service";
import {
  forgotPasswordSchema,
  loginSchema,
  refreshSchema,
  resendOtpSchema,
  resetPasswordSchema,
  signupSchema,
  verifyOtpSchema,
} from "./auth.types";

export async function signupHandler(req: Request, res: Response) {
  const { email, password } = signupSchema.parse(req.body);
  const result = await authService.signup(email, password);
  res.status(201).json(result);
}

export async function verifyOtpHandler(req: Request, res: Response) {
  const { email, otp } = verifyOtpSchema.parse(req.body);
  const result = await authService.verifySignupOtp(email, otp);
  res.status(200).json(result);
}

export async function resendOtpHandler(req: Request, res: Response) {
  const { email, purpose } = resendOtpSchema.parse(req.body);
  const result = await authService.resendOtp(email, purpose);
  res.status(200).json(result);
}

export async function loginHandler(req: Request, res: Response) {
  const { email, password } = loginSchema.parse(req.body);
  const result = await authService.login(email, password);
  res.status(200).json(result);
}

export async function forgotPasswordHandler(req: Request, res: Response) {
  const { email } = forgotPasswordSchema.parse(req.body);
  const result = await authService.forgotPassword(email);
  res.status(200).json(result);
}

export async function resetPasswordHandler(req: Request, res: Response) {
  const { email, otp, newPassword } = resetPasswordSchema.parse(req.body);
  const result = await authService.resetPassword(email, otp, newPassword);
  res.status(200).json(result);
}

export async function refreshHandler(req: Request, res: Response) {
  const { refreshToken } = refreshSchema.parse(req.body);
  const result = await authService.refreshSession(refreshToken);
  res.status(200).json(result);
}

export async function logoutHandler(req: Request, res: Response) {
  const result = await authService.logout(req.userId!);
  res.status(200).json(result);
}

export async function meHandler(req: Request, res: Response) {
  res.status(200).json({ userId: req.userId });
}
