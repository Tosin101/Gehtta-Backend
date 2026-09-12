import { Router } from "express";
import { asyncHandler } from "../../lib/asyncHandler";
import { requireAuth } from "../../middleware/requireAuth";
import * as eventsController from "./events.controller";

export const eventsRouter = Router();

eventsRouter.use(requireAuth);

eventsRouter.post("/", asyncHandler(eventsController.createEventHandler));
eventsRouter.get("/", asyncHandler(eventsController.listEventsHandler));
eventsRouter.get("/:id", asyncHandler(eventsController.getEventHandler));
eventsRouter.post("/:id/join", asyncHandler(eventsController.joinEventHandler));
eventsRouter.post("/:id/ratings", asyncHandler(eventsController.submitRatingHandler));
