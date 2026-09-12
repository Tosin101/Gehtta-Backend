import crypto from "crypto";
import { db } from "../../db/client";
import { AppError } from "../../middleware/errorHandler";
import { initializeTransaction, verifyTransaction } from "../../lib/paystack";
import { createNotification } from "../notifications/notifications.service";

export async function getWallet(userId: string) {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError("User not found.", 404);

  const transactions = await db.walletTransaction.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  return { balanceKobo: user.walletBalanceKobo, transactions };
}

export async function initiateTopup(userId: string, amountKobo: number) {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError("User not found.", 404);

  const reference = `topup-${userId}-${crypto.randomUUID()}`;

  await db.walletTransaction.create({
    data: {
      userId,
      type: "TOPUP",
      amountKobo,
      reference,
      status: "PENDING",
    },
  });

  const { authorization_url } = await initializeTransaction({
    email: user.email,
    amountKobo,
    reference,
  });

  return { authorizationUrl: authorization_url, reference };
}

/**
 * Called from the Paystack webhook once payment succeeds. Re-verifies with
 * Paystack directly (never trusts the webhook payload alone — signature
 * verification proves the request came from Paystack, but the actual
 * amount/status should still be confirmed via the API) before crediting anything.
 */
export async function confirmTopup(reference: string) {
  const transaction = await db.walletTransaction.findUnique({ where: { reference } });
  if (!transaction || transaction.type !== "TOPUP") return;
  if (transaction.status === "SUCCESS") return; // already processed — webhooks can fire more than once

  const verified = await verifyTransaction(reference);
  if (verified.status !== "success") {
    await db.walletTransaction.update({
      where: { reference },
      data: { status: "FAILED" },
    });
    return;
  }

  await db.$transaction([
    db.walletTransaction.update({
      where: { reference },
      data: { status: "SUCCESS" },
    }),
    db.user.update({
      where: { id: transaction.userId },
      data: { walletBalanceKobo: { increment: transaction.amountKobo } },
    }),
  ]);

  await createNotification({
    userId: transaction.userId,
    type: "WALLET_TOPUP",
    title: "Wallet topped up",
    body: `₦${(transaction.amountKobo / 100).toLocaleString()} was added to your wallet.`,
  });
}

/**
 * Internal helper — called by the Dates module when a reservation is
 * confirmed. Throws if the balance is insufficient rather than letting the
 * balance go negative.
 */
export async function debitWallet(userId: string, amountKobo: number, reason: string) {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError("User not found.", 404);

  if (user.walletBalanceKobo < amountKobo) {
    throw new AppError("Insufficient wallet balance.", 402);
  }

  const reference = `debit-${userId}-${crypto.randomUUID()}`;

  await db.$transaction([
    db.walletTransaction.create({
      data: {
        userId,
        type: "DATE_DEBIT",
        amountKobo,
        reference,
        status: "SUCCESS",
        metadata: { reason },
      },
    }),
    db.user.update({
      where: { id: userId },
      data: { walletBalanceKobo: { decrement: amountKobo } },
    }),
  ]);

  return { reference };
}

export async function refundWallet(userId: string, amountKobo: number, reason: string) {
  const reference = `refund-${userId}-${crypto.randomUUID()}`;

  await db.$transaction([
    db.walletTransaction.create({
      data: {
        userId,
        type: "REFUND",
        amountKobo,
        reference,
        status: "SUCCESS",
        metadata: { reason },
      },
    }),
    db.user.update({
      where: { id: userId },
      data: { walletBalanceKobo: { increment: amountKobo } },
    }),
  ]);

  return { reference };
}
