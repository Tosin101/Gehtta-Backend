import { Request, Response } from "express";
import * as circleService from "./circle.service";
import { createCommentSchema, createPostSchema, reactSchema, reportPostSchema } from "./circle.types";

export async function listPostsHandler(req: Request, res: Response) {
  const posts = await circleService.listPosts(req.userId!);
  res.json({ posts });
}

export async function createPostHandler(req: Request, res: Response) {
  const body = createPostSchema.parse(req.body);
  const post = await circleService.createPost(req.userId!, body);
  res.status(201).json(post);
}

export async function getPostHandler(req: Request, res: Response) {
  const post = await circleService.getPost(req.params.id);
  res.json(post);
}

export async function addCommentHandler(req: Request, res: Response) {
  const { content } = createCommentSchema.parse(req.body);
  const comment = await circleService.addComment(req.params.id, req.userId!, content);
  res.status(201).json(comment);
}

export async function reactHandler(req: Request, res: Response) {
  const { type } = reactSchema.parse(req.body);
  const reaction = await circleService.react(req.params.id, req.userId!, type);
  res.json(reaction);
}

export async function removeReactionHandler(req: Request, res: Response) {
  const result = await circleService.removeReaction(req.params.id, req.userId!);
  res.json(result);
}

export async function hidePostHandler(req: Request, res: Response) {
  const result = await circleService.hidePost(req.userId!, req.params.id);
  res.json(result);
}

export async function reportPostHandler(req: Request, res: Response) {
  const { reason } = reportPostSchema.parse(req.body);
  const result = await circleService.reportPost(req.userId!, req.params.id, reason);
  res.json(result);
}

export async function blockUserHandler(req: Request, res: Response) {
  const result = await circleService.blockUser(req.userId!, req.params.userId);
  res.json(result);
}
