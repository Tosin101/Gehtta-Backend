import { Request, Response } from "express";
import * as matchesService from "./matches.service";
import * as datesService from "./dates.service";
import {
  callDecisionSchema,
  proposeCallTimeSchema,
  proposeReservationSchema,
} from "./matches.types";

export async function listMatchesHandler(req: Request, res: Response) {
  const matches = await matchesService.listMatches(req.userId!);
  res.json({ matches });
}

export async function getMatchHandler(req: Request, res: Response) {
  const match = await matchesService.getMatchForViewer(req.params.id, req.userId!);
  res.json(match);
}

export async function proposeCallTimeHandler(req: Request, res: Response) {
  const { proposedAt } = proposeCallTimeSchema.parse(req.body);
  const call = await matchesService.proposeCallTime(req.params.id, req.userId!, proposedAt);
  res.json(call);
}

export async function acceptCallTimeHandler(req: Request, res: Response) {
  const call = await matchesService.acceptCallTime(req.params.id, req.userId!);
  res.json(call);
}

export async function getCallJoinInfoHandler(req: Request, res: Response) {
  const info = await matchesService.getCallJoinInfo(req.params.id, req.userId!);
  res.json(info);
}

export async function startCallHandler(req: Request, res: Response) {
  const result = await matchesService.startCall(req.params.id, req.userId!);
  res.json(result);
}

export async function endCallHandler(req: Request, res: Response) {
  const result = await matchesService.endCall(req.params.id, req.userId!);
  res.json(result);
}

export async function submitRevealHandler(req: Request, res: Response) {
  const result = await matchesService.submitReveal(req.params.id, req.userId!);
  res.json(result);
}

export async function submitDecisionHandler(req: Request, res: Response) {
  const { decision } = callDecisionSchema.parse(req.body);
  const result = await matchesService.submitDecision(req.params.id, req.userId!, decision);
  res.json(result);
}

export async function proposeReservationHandler(req: Request, res: Response) {
  const body = proposeReservationSchema.parse(req.body);
  const reservation = await datesService.proposeReservation(req.params.id, req.userId!, body);
  res.status(201).json(reservation);
}

export async function confirmReservationHandler(req: Request, res: Response) {
  const reservation = await datesService.confirmReservation(req.params.id, req.userId!);
  res.json(reservation);
}

export async function cancelReservationHandler(req: Request, res: Response) {
  const reservation = await datesService.cancelReservation(req.params.id, req.userId!);
  res.json(reservation);
}

export async function getReservationHandler(req: Request, res: Response) {
  const reservation = await datesService.getReservation(req.params.id, req.userId!);
  res.json(reservation);
}
