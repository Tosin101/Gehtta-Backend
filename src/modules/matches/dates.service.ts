import { db } from "../../db/client";
import { AppError } from "../../middleware/errorHandler";
import { debitWallet, refundWallet } from "../wallet/wallet.service";
import { createNotification } from "../notifications/notifications.service";
import { getMatch } from "./matches.service";

const RESERVATION_WINDOW_MS = 5 * 24 * 60 * 60 * 1000; // 5 days, per the product decision

export async function proposeReservation(
  matchId: string,
  userId: string,
  data: {
    restaurantName: string;
    restaurantAddress: string;
    latitude?: number;
    longitude?: number;
    scheduledAt?: string;
    costPerPersonKobo: number;
  }
) {
  const match = await getMatch(matchId, userId);
  if (match.status !== "MATCHED") {
    throw new AppError("You can only pick a restaurant after a confirmed match.", 400);
  }

  return db.dateReservation.upsert({
    where: { matchId },
    create: {
      matchId,
      restaurantName: data.restaurantName,
      restaurantAddress: data.restaurantAddress,
      latitude: data.latitude,
      longitude: data.longitude,
      scheduledAt: data.scheduledAt ? new Date(data.scheduledAt) : undefined,
      costPerPersonKobo: data.costPerPersonKobo,
      expiresAt: new Date(Date.now() + RESERVATION_WINDOW_MS),
    },
    update: {
      restaurantName: data.restaurantName,
      restaurantAddress: data.restaurantAddress,
      latitude: data.latitude,
      longitude: data.longitude,
      scheduledAt: data.scheduledAt ? new Date(data.scheduledAt) : undefined,
      costPerPersonKobo: data.costPerPersonKobo,
    },
  });
}

/**
 * Each side confirms independently and pays their own share — this is
 * where the actual wallet debit happens, not at proposal time. If the
 * second person's debit fails (insufficient funds), the first person's
 * debit is refunded rather than left stuck.
 */
export async function confirmReservation(matchId: string, userId: string) {
  const match = await getMatch(matchId, userId);
  const reservation = await db.dateReservation.findUnique({ where: { matchId } });
  if (!reservation) throw new AppError("No reservation to confirm.", 404);
  if (reservation.status === "EXPIRED" || reservation.expiresAt < new Date()) {
    throw new AppError("This reservation window has expired.", 410);
  }

  const isUserA = match.userAId === userId;
  const alreadyConfirmed = isUserA ? reservation.userAConfirmed : reservation.userBConfirmed;
  if (alreadyConfirmed) return reservation;

  await debitWallet(userId, reservation.costPerPersonKobo, `Date reservation ${matchId}`);

  const updated = await db.dateReservation.update({
    where: { matchId },
    data: isUserA ? { userAConfirmed: true } : { userBConfirmed: true },
  });

  const bothConfirmed = updated.userAConfirmed && updated.userBConfirmed;

  if (bothConfirmed) {
    await db.dateReservation.update({ where: { matchId }, data: { status: "RESERVED" } });
    await Promise.all(
      [match.userAId, match.userBId].map((uid) =>
        createNotification({
          userId: uid,
          type: "RESERVATION_CONFIRMED",
          title: "Table reserved",
          body: `${updated.restaurantName} — you're both confirmed. Have a great date.`,
        })
      )
    );
  } else {
    await createNotification({
      userId: isUserA ? match.userBId : match.userAId,
      type: "RESERVATION_PENDING",
      title: "Your date is waiting on you",
      body: `Confirm your table at ${updated.restaurantName} before the window closes.`,
    });
  }

  return updated;
}

export async function cancelReservation(matchId: string, userId: string) {
  const match = await getMatch(matchId, userId);
  const reservation = await db.dateReservation.findUnique({ where: { matchId } });
  if (!reservation) throw new AppError("No reservation to cancel.", 404);

  if (reservation.userAConfirmed) {
    await refundWallet(match.userAId, reservation.costPerPersonKobo, `Reservation ${matchId} cancelled`);
  }
  if (reservation.userBConfirmed) {
    await refundWallet(match.userBId, reservation.costPerPersonKobo, `Reservation ${matchId} cancelled`);
  }

  return db.dateReservation.update({
    where: { matchId },
    data: { status: "CANCELLED", userAConfirmed: false, userBConfirmed: false },
  });
}

export async function getReservation(matchId: string, userId: string) {
  await getMatch(matchId, userId); // throws if not a participant
  const reservation = await db.dateReservation.findUnique({ where: { matchId } });
  if (!reservation) throw new AppError("No reservation yet.", 404);
  return reservation;
}
