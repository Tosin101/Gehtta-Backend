import { Request, Response } from "express";
import * as eventsService from "./events.service";
import { createEventSchema, submitRatingSchema } from "./events.types";

export async function createEventHandler(req: Request, res: Response) {
  const body = createEventSchema.parse(req.body);
  const event = await eventsService.createEvent(req.userId!, body);
  res.status(201).json(event);
}

export async function listEventsHandler(req: Request, res: Response) {
  const events = await eventsService.listEvents(req.userId!);
  res.json({ events });
}

export async function getEventHandler(req: Request, res: Response) {
  const event = await eventsService.getEvent(req.params.id);
  res.json(event);
}

export async function joinEventHandler(req: Request, res: Response) {
  const guest = await eventsService.joinEvent(req.params.id, req.userId!);
  res.status(201).json(guest);
}

export async function submitRatingHandler(req: Request, res: Response) {
  const { rateeId, score, traits } = submitRatingSchema.parse(req.body);
  const rating = await eventsService.submitRating(req.params.id, req.userId!, rateeId, score, traits);
  res.status(201).json(rating);
}
