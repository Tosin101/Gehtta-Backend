import crypto from "crypto";
import { Prisma } from "@prisma/client";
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
 * Paystack directly (never trusts the webhook payload alone: signature
 * verification proves the request came from Paystack, but the actual
 * amount/status should still be confirmed via the API) before crediting anything.
 */
export async function confirmTopup(reference: string) {
  const transaction = await db.walletTransaction.findUnique({ where: { reference } });
  if (!transaction || transaction.type !== "TOPUP") return;
  if (transaction.status === "SUCCESS") return; // already processed, webhooks can fire more than once

  const verified = await verifyTransaction(reference);
  const paidInFull = verified.status === "success" && verified.amount === transaction.amountKobo;

  if (!paidInFull) {
    if (verified.status === "success") {
      console.error(
        `Top-up ${reference}: Paystack reports ${verified.amount} kobo, expected ${transaction.amountKobo}. Not credited, needs a manual look.`
      );
    }
    await db.walletTransaction.updateMany({
      where: { reference, status: "PENDING" },
      data: { status: "FAILED" },
    });
    return;
  }

  // Paystack can deliver the same webhook twice at the same moment. Only the
  // request that flips the row to SUCCESS is allowed to credit the wallet.
  const credited = await db.$transaction(async (tx) => {
    const claimed = await tx.walletTransaction.updateMany({
      where: { reference, status: { not: "SUCCESS" } },
      data: { status: "SUCCESS" },
    });
    if (claimed.count === 0) return false;

    await tx.user.update({
      where: { id: transaction.userId },
      data: { walletBalanceKobo: { increment: transaction.amountKobo } },
    });
    return true;
  });
  if (!credited) return;

  await createNotification({
    userId: transaction.userId,
    type: "WALLET_TOPUP",
    title: "Wallet topped up",
    body: `₦${(transaction.amountKobo / 100).toLocaleString()} was added to your wallet.`,
  });
}

/**
 * Takes money out of a wallet. Always runs inside the caller's transaction,
 * so the charge and whatever it pays for either both happen or neither does.
 *
 * The balance check and the deduction are one database statement, so two
 * charges at the same moment can't both spend the same money.
 */
export async function debitWallet(
  tx: Prisma.TransactionClient,
  userId: string,
  amountKobo: number,
  reason: string
) {
  const charged = await tx.user.updateMany({
    where: { id: userId, walletBalanceKobo: { gte: amountKobo } },
    data: { walletBalanceKobo: { decrement: amountKobo } },
  });
  if (charged.count === 0) throw new AppError("Insufficient wallet balance.", 402);

  const reference = `debit-${userId}-${crypto.randomUUID()}`;
  await tx.walletTransaction.create({
    data: { userId, type: "DATE_DEBIT", amountKobo, reference, status: "SUCCESS", metadata: { reason } },
  });
  return { reference };
}

/** Puts money back into a wallet. Runs inside the caller's transaction, same reason as debitWallet. */
export async function refundWallet(
  tx: Prisma.TransactionClient,
  userId: string,
  amountKobo: number,
  reason: string
) {
  await tx.user.update({
    where: { id: userId },
    data: { walletBalanceKobo: { increment: amountKobo } },
  });

  const reference = `refund-${userId}-${crypto.randomUUID()}`;
  await tx.walletTransaction.create({
    data: { userId, type: "REFUND", amountKobo, reference, status: "SUCCESS", metadata: { reason } },
  });
  return { reference };
}
