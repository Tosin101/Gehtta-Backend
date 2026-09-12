import { Router } from "express";
import { asyncHandler } from "../../lib/asyncHandler";
import { requireAuth } from "../../middleware/requireAuth";
import * as walletController from "./wallet.controller";

export const walletRouter = Router();

// Webhook has no auth — Paystack calls it directly, trust comes from the signature.
walletRouter.post("/webhook", asyncHandler(walletController.paystackWebhookHandler));

walletRouter.use(requireAuth);
walletRouter.get("/", asyncHandler(walletController.getWalletHandler));
walletRouter.post("/topup", asyncHandler(walletController.initiateTopupHandler));
