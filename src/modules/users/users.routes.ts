import { Router } from "express";
import { asyncHandler } from "../../lib/asyncHandler";
import { requireAuth } from "../../middleware/requireAuth";
import * as usersController from "./users.controller";

export const usersRouter = Router();

// MetaMap calls this directly — no auth header, same pattern as the
// Paystack webhook. Must be registered BEFORE requireAuth below, or the
// auth middleware would reject MetaMap's own server-to-server call.
usersRouter.post("/webhooks/metamap", asyncHandler(usersController.metamapWebhookHandler));

usersRouter.use(requireAuth);

// Onboarding: profile -> quiz -> ID verification -> voice intro -> photo,
// same order as the frontend screens.
usersRouter.get("/me", asyncHandler(usersController.getMyProfileHandler));
usersRouter.patch("/me", asyncHandler(usersController.updateProfileHandler));

usersRouter.post("/me/quiz", asyncHandler(usersController.submitQuizHandler));
usersRouter.get("/me/quiz/result", asyncHandler(usersController.getCompatibilityResultHandler));

// Returns MetaMap SDK config for the frontend to launch the verification
// widget — the actual result arrives later via the webhook above.
usersRouter.post("/me/id-verification/start", asyncHandler(usersController.startIdVerificationHandler));
usersRouter.get("/me/id-verification", asyncHandler(usersController.getIdVerificationStatusHandler));

usersRouter.post("/me/uploads/presign", asyncHandler(usersController.getUploadUrlHandler));
usersRouter.post("/me/uploads/confirm", asyncHandler(usersController.confirmUploadHandler));

// Public-safe view of another user — used on event/match screens.
usersRouter.get("/:id/public", asyncHandler(usersController.getPublicProfileHandler));
