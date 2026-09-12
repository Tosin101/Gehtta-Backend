import { Router } from "express";
import { asyncHandler } from "../../lib/asyncHandler";
import { requireAuth } from "../../middleware/requireAuth";
import * as authController from "./auth.controller";

export const authRouter = Router();

// Matches the frontend's Sign up → Account verification flow.
authRouter.post("/signup", asyncHandler(authController.signupHandler));
authRouter.post("/verify-otp", asyncHandler(authController.verifyOtpHandler));
authRouter.post("/resend-otp", asyncHandler(authController.resendOtpHandler));

// Matches Sign In → Reset Password flow.
authRouter.post("/login", asyncHandler(authController.loginHandler));
authRouter.post("/forgot-password", asyncHandler(authController.forgotPasswordHandler));
authRouter.post("/reset-password", asyncHandler(authController.resetPasswordHandler));

// Session management.
authRouter.post("/refresh", asyncHandler(authController.refreshHandler));
authRouter.post("/logout", requireAuth, asyncHandler(authController.logoutHandler));
authRouter.get("/me", requireAuth, asyncHandler(authController.meHandler));
