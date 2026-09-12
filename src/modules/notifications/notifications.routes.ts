import { Router } from "express";
import { asyncHandler } from "../../lib/asyncHandler";
import { requireAuth } from "../../middleware/requireAuth";
import * as notificationsController from "./notifications.controller";

export const notificationsRouter = Router();

notificationsRouter.use(requireAuth);
notificationsRouter.get("/", asyncHandler(notificationsController.listHandler));
notificationsRouter.patch("/:id/read", asyncHandler(notificationsController.markReadHandler));
notificationsRouter.patch("/read-all", asyncHandler(notificationsController.markAllReadHandler));
