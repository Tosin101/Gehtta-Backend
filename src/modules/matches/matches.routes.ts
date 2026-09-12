import { Router } from "express";
import { asyncHandler } from "../../lib/asyncHandler";
import { requireAuth } from "../../middleware/requireAuth";
import * as matchesController from "./matches.controller";

export const matchesRouter = Router();

matchesRouter.use(requireAuth);

matchesRouter.get("/", asyncHandler(matchesController.listMatchesHandler));
matchesRouter.get("/:id", asyncHandler(matchesController.getMatchHandler));

// Call scheduling: propose -> accept (creates the Daily room) -> join.
matchesRouter.post("/:id/call/propose", asyncHandler(matchesController.proposeCallTimeHandler));
matchesRouter.post("/:id/call/accept", asyncHandler(matchesController.acceptCallTimeHandler));
matchesRouter.get("/:id/call/join", asyncHandler(matchesController.getCallJoinInfoHandler));
matchesRouter.post("/:id/call/start", asyncHandler(matchesController.startCallHandler));
matchesRouter.post("/:id/call/end", asyncHandler(matchesController.endCallHandler));

// Reveal + the post-call Match/Pop decision.
matchesRouter.post("/:id/reveal", asyncHandler(matchesController.submitRevealHandler));
matchesRouter.post("/:id/decision", asyncHandler(matchesController.submitDecisionHandler));

// Restaurant + reservation, gated on status === MATCHED.
matchesRouter.post("/:id/reservation", asyncHandler(matchesController.proposeReservationHandler));
matchesRouter.get("/:id/reservation", asyncHandler(matchesController.getReservationHandler));
matchesRouter.post("/:id/reservation/confirm", asyncHandler(matchesController.confirmReservationHandler));
matchesRouter.post("/:id/reservation/cancel", asyncHandler(matchesController.cancelReservationHandler));
