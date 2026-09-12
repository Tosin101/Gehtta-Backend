/**
 * Railway cron job. Run every 15–30 min:
 *   npx tsx src/jobs/sendCallReminders.ts
 *
 * Reminds both people ~1 hour before a scheduled call. `reminderSentAt`
 * stops this from emailing the same reminder twice on the next run.
 */
import { db } from "../db/client";
import { createNotification } from "../modules/notifications/notifications.service";

const REMINDER_WINDOW_START_MS = 45 * 60 * 1000; // 45 min from now
const REMINDER_WINDOW_END_MS = 75 * 60 * 1000; // 75 min from now — a 30-min catch window for the job's own run frequency

async function main() {
  const now = Date.now();

  const upcoming = await db.call.findMany({
    where: {
      status: "SCHEDULED",
      reminderSentAt: null,
      scheduledAt: {
        gte: new Date(now + REMINDER_WINDOW_START_MS),
        lte: new Date(now + REMINDER_WINDOW_END_MS),
      },
    },
    include: { match: true },
  });

  console.log(`Sending ${upcoming.length} call reminder(s).`);

  for (const call of upcoming) {
    await Promise.all(
      [call.match.userAId, call.match.userBId].map((uid) =>
        createNotification({
          userId: uid,
          type: "CALL_REMINDER",
          title: "Your call is coming up",
          body: "You have a Gehtta call starting in about an hour.",
        })
      )
    );

    await db.call.update({ where: { id: call.id }, data: { reminderSentAt: new Date() } });
  }

  await db.$disconnect();
}

main().catch((err) => {
  console.error("sendCallReminders job failed:", err);
  process.exit(1);
});
