import { Request, Response } from "express";
import * as notificationsService from "./notifications.service";

export async function listHandler(req: Request, res: Response) {
  const notifications = await notificationsService.listNotifications(req.userId!);
  res.json({ notifications });
}

export async function markReadHandler(req: Request, res: Response) {
  await notificationsService.markAsRead(req.userId!, req.params.id);
  res.json({ message: "Marked as read." });
}

export async function markAllReadHandler(req: Request, res: Response) {
  await notificationsService.markAllAsRead(req.userId!);
  res.json({ message: "All marked as read." });
}
