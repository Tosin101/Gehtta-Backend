import { Router } from "express";
import { asyncHandler } from "../../lib/asyncHandler";
import { requireAuth } from "../../middleware/requireAuth";
import * as circleController from "./circle.controller";

export const circleRouter = Router();

circleRouter.use(requireAuth);

circleRouter.get("/posts", asyncHandler(circleController.listPostsHandler));
circleRouter.post("/posts", asyncHandler(circleController.createPostHandler));
circleRouter.get("/posts/:id", asyncHandler(circleController.getPostHandler));
circleRouter.post("/posts/:id/comments", asyncHandler(circleController.addCommentHandler));
circleRouter.post("/posts/:id/react", asyncHandler(circleController.reactHandler));
circleRouter.delete("/posts/:id/react", asyncHandler(circleController.removeReactionHandler));

// Moderation: three distinct actions, per the product decision.
circleRouter.post("/posts/:id/hide", asyncHandler(circleController.hidePostHandler));
circleRouter.post("/posts/:id/report", asyncHandler(circleController.reportPostHandler));
circleRouter.post("/users/:userId/block", asyncHandler(circleController.blockUserHandler));
