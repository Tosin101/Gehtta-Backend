import { Router } from "express";
import { asyncHandler } from "../../lib/asyncHandler";
import { requireAuth } from "../../middleware/requireAuth";
import * as usersController from "./users.controller";

export const usersRouter = Router();

usersRouter.use(requireAuth);

// Onboarding: profile -> quiz -> ID verification -> voice intro -> photo,
// same order as the frontend screens.
usersRouter.get("/me", asyncHandler(usersController.getMyProfileHandler));
usersRouter.patch("/me", asyncHandler(usersController.updateProfileHandler));

usersRouter.post("/me/quiz", asyncHandler(usersController.submitQuizHandler));
usersRouter.get("/me/quiz/result", asyncHandler(usersController.getCompatibilityResultHandler));

usersRouter.post("/me/id-verification", asyncHandler(usersController.submitIdVerificationHandler));
usersRouter.get("/me/id-verification", asyncHandler(usersController.getIdVerificationStatusHandler));

usersRouter.post("/me/uploads/presign", asyncHandler(usersController.getUploadUrlHandler));
usersRouter.post("/me/uploads/confirm", asyncHandler(usersController.confirmUploadHandler));

// Public-safe view of another user — used on event/match screens.
usersRouter.get("/:id/public", asyncHandler(usersController.getPublicProfileHandler));
