/**
 * Railway cron job. Run every hour:
 *   npx tsx src/jobs/expireReservations.ts
 *
 * A reservation past its 5-day window and not fully confirmed by both
 * people gets expired, and anyone who already paid their half gets refunded.
 */
import { db } from "../db/client";
import { refundWallet } from "../modules/wallet/wallet.service";

async function main() {
  const expired = await db.dateReservation.findMany({
    where: { status: "PENDING", expiresAt: { lte: new Date() } },
    include: { match: true },
  });

  console.log(`Found ${expired.length} expired reservation(s).`);

  for (const reservation of expired) {
    if (reservation.userAConfirmed) {
      await refundWallet(
        reservation.match.userAId,
        reservation.costPerPersonKobo,
        `Reservation ${reservation.matchId} expired`
      );
    }
    if (reservation.userBConfirmed) {
      await refundWallet(
        reservation.match.userBId,
        reservation.costPerPersonKobo,
        `Reservation ${reservation.matchId} expired`
      );
    }

    await db.dateReservation.update({
      where: { id: reservation.id },
      data: { status: "EXPIRED" },
    });
  }

  await db.$disconnect();
}

main().catch((err) => {
  console.error("expireReservations job failed:", err);
  process.exit(1);
});
