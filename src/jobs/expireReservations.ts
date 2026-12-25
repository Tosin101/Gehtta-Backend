/**
 * Railway cron job. Run every hour:
 *   npx tsx src/jobs/expireReservations.ts
 *
 * A reservation past its 5-day window and not fully confirmed by both
 * people gets expired, and anyone who already paid their half gets refunded.
 */
import { db } from "../db/client";
import { expireReservation } from "../modules/matches/dates.service";

async function main() {
  const expired = await db.dateReservation.findMany({
    where: { status: "PENDING", expiresAt: { lte: new Date() } },
    select: { id: true },
  });

  console.log(`Found ${expired.length} expired reservation(s).`);

  let failures = 0;
  for (const { id } of expired) {
    try {
      await expireReservation(id);
    } catch (err) {
      // One bad row shouldn't stop everyone else getting their refund.
      failures += 1;
      console.error(`Could not expire reservation ${id}:`, err);
    }
  }

  await db.$disconnect();
  if (failures > 0) process.exit(1);
}

main().catch((err) => {
  console.error("expireReservations job failed:", err);
  process.exit(1);
});
