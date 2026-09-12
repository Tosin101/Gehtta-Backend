import { Request, Response } from "express";
import { verifyWebhookSignature } from "../../lib/paystack";
import { AppError } from "../../middleware/errorHandler";
import * as walletService from "./wallet.service";
import { initiateTopupSchema } from "./wallet.types";

export async function getWalletHandler(req: Request, res: Response) {
  const wallet = await walletService.getWallet(req.userId!);
  res.json(wallet);
}

export async function initiateTopupHandler(req: Request, res: Response) {
  const { amountKobo } = initiateTopupSchema.parse(req.body);
  const result = await walletService.initiateTopup(req.userId!, amountKobo);
  res.json(result);
}

/**
 * Paystack calls this directly — no auth header, no userId. Trust is
 * established entirely through the signature check below, which is why
 * verifying it isn't optional.
 */
export async function paystackWebhookHandler(req: Request, res: Response) {
  const signature = req.headers["x-paystack-signature"] as string | undefined;

  if (!req.rawBody || !verifyWebhookSignature(req.rawBody, signature)) {
    throw new AppError("Invalid signature.", 401);
  }

  const event = req.body as { event: string; data: { reference: string } };

  if (event.event === "charge.success") {
    await walletService.confirmTopup(event.data.reference);
  }

  // Paystack expects a fast 200 regardless of what the event was, or it retries unnecessarily.
  res.sendStatus(200);
}
