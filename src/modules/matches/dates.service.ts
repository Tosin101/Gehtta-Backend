import { DateReservation, Prisma } from "@prisma/client";
import { db } from "../../db/client";
import { AppError } from "../../middleware/errorHandler";
import { debitWallet, refundWallet } from "../wallet/wallet.service";
import { createNotification } from "../notifications/notifications.service";
import { getMatch } from "./matches.service";

const RESERVATION_WINDOW_MS = 5 * 24 * 60 * 60 * 1000; // 5 days, per the product decision

type MatchSides = { userAId: string; userBId: string };

/**
 * Loads a match's reservation and locks it until the transaction ends. Every
 * action that touches a reservation goes through here, so two taps, two people,
 * or a tap and the hourly expiry job are always handled one after the other.
 *
 * It locks the match row, because the reservation may not exist yet.
 */
async function lockReservation(tx: Prisma.TransactionClient, matchId: string) {
  await tx.$queryRaw`SELECT "id" FROM "matches" WHERE "id" = ${matchId} FOR UPDATE`;
  return tx.dateReservation.findUnique({ where: { matchId } });
}

/** Gives back exactly what each person paid, then records that nothing is owed. */
async function refundAndClose(
  tx: Prisma.TransactionClient,
  reservation: DateReservation,
  match: MatchSides,
  status: "CANCELLED" | "EXPIRED"
) {
  const reason = `Reservation ${reservation.matchId} ${status.toLowerCase()}`;

  if (reservation.userAPaidKobo > 0) {
    await refundWallet(tx, match.userAId, reservation.userAPaidKobo, reason);
  }
  if (reservation.userBPaidKobo > 0) {
    await refundWallet(tx, match.userBId, reservation.userBPaidKobo, reason);
  }

  return tx.dateReservation.update({
    where: { id: reservation.id },
    data: {
      status,
      userAConfirmed: false,
      userBConfirmed: false,
      userAPaidKobo: 0,
      userBPaidKobo: 0,
    },
  });
}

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

  const details = {
    restaurantName: data.restaurantName,
    restaurantAddress: data.restaurantAddress,
    latitude: data.latitude ?? null,
    longitude: data.longitude ?? null,
    scheduledAt: data.scheduledAt ? new Date(data.scheduledAt) : null,
    costPerPersonKobo: data.costPerPersonKobo,
  };
  const freshWindow = () => new Date(Date.now() + RESERVATION_WINDOW_MS);

  return db.$transaction(async (tx) => {
    const existing = await lockReservation(tx, matchId);

    if (!existing) {
      return tx.dateReservation.create({ data: { matchId, ...details, expiresAt: freshWindow() } });
    }

    if (existing.status === "COMPLETED") {
      throw new AppError("This date has already happened.", 409);
    }

    // Once anyone has paid, the restaurant and price are locked. Cancelling
    // refunds both people, and after that a new table can be picked.
    if (existing.userAPaidKobo > 0 || existing.userBPaidKobo > 0) {
      throw new AppError(
        "Someone has already paid for this table. Cancel it first to pick a different one.",
        409
      );
    }

    // A cancelled or expired reservation starts again with a full window.
    const isOver = existing.status !== "PENDING" || existing.expiresAt < new Date();
    return tx.dateReservation.update({
      where: { matchId },
      data: {
        ...details,
        status: "PENDING",
        userAConfirmed: false,
        userBConfirmed: false,
        ...(isOver ? { expiresAt: freshWindow() } : {}),
      },
    });
  });
}

/**
 * Each side confirms independently and pays their own share. The wallet charge
 * and the confirmation are saved together: if either fails, neither happens.
 * If the second person never pays, the first gets their money back when the
 * reservation is cancelled or expires.
 */
export async function confirmReservation(matchId: string, userId: string) {
  const match = await getMatch(matchId, userId);
  const isUserA = match.userAId === userId;

  const { reservation, justPaid } = await db.$transaction(async (tx) => {
    const current = await lockReservation(tx, matchId);
    if (!current) throw new AppError("No reservation to confirm.", 404);

    const alreadyConfirmed = isUserA ? current.userAConfirmed : current.userBConfirmed;
    if (alreadyConfirmed) return { reservation: current, justPaid: false };

    if (current.status === "EXPIRED" || (current.status === "PENDING" && current.expiresAt < new Date())) {
      throw new AppError("This reservation window has expired.", 410);
    }
    if (current.status !== "PENDING") {
      throw new AppError("This reservation is no longer open. Pick a table again.", 409);
    }

    const amount = current.costPerPersonKobo;
    await debitWallet(tx, userId, amount, `Date reservation ${matchId}`);

    const otherConfirmed = isUserA ? current.userBConfirmed : current.userAConfirmed;
    const updated = await tx.dateReservation.update({
      where: { matchId },
      data: {
        ...(isUserA
          ? { userAConfirmed: true, userAPaidKobo: amount }
          : { userBConfirmed: true, userBPaidKobo: amount }),
        ...(otherConfirmed ? { status: "RESERVED" as const } : {}),
      },
    });
    return { reservation: updated, justPaid: true };
  });

  if (!justPaid) return reservation;

  if (reservation.status === "RESERVED") {
    await Promise.all(
      [match.userAId, match.userBId].map((uid) =>
        createNotification({
          userId: uid,
          type: "RESERVATION_CONFIRMED",
          title: "Table reserved",
          body: `${reservation.restaurantName}: you're both confirmed. Have a great date.`,
        })
      )
    );
  } else {
    await createNotification({
      userId: isUserA ? match.userBId : match.userAId,
      type: "RESERVATION_PENDING",
      title: "Your date is waiting on you",
      body: `Confirm your table at ${reservation.restaurantName} before the window closes.`,
    });
  }

  return reservation;
}

export async function cancelReservation(matchId: string, userId: string) {
  const match = await getMatch(matchId, userId);

  return db.$transaction(async (tx) => {
    const reservation = await lockReservation(tx, matchId);
    if (!reservation) throw new AppError("No reservation to cancel.", 404);

    if (reservation.status !== "PENDING" && reservation.status !== "RESERVED") {
      throw new AppError("This reservation is already closed.", 409);
    }
    if (
      reservation.status === "RESERVED" &&
      reservation.scheduledAt &&
      reservation.scheduledAt <= new Date()
    ) {
      throw new AppError("This date's time has already passed, so it can't be cancelled.", 409);
    }

    return refundAndClose(tx, reservation, match, "CANCELLED");
  });
}

/**
 * Used by the hourly expiry job. Checks everything again once it holds the
 * lock, because someone may have paid or cancelled since the job built its list.
 */
export async function expireReservation(reservationId: string) {
  const found = await db.dateReservation.findUnique({
    where: { id: reservationId },
    include: { match: true },
  });
  if (!found) return null;

  return db.$transaction(async (tx) => {
    const reservation = await lockReservation(tx, found.matchId);
    if (!reservation || reservation.status !== "PENDING" || reservation.expiresAt > new Date()) {
      return null;
    }
    return refundAndClose(tx, reservation, found.match, "EXPIRED");
  });
}

export async function getReservation(matchId: string, userId: string) {
  await getMatch(matchId, userId); // throws if not a participant
  const reservation = await db.dateReservation.findUnique({ where: { matchId } });
  if (!reservation) throw new AppError("No reservation yet.", 404);
  return reservation;
}
