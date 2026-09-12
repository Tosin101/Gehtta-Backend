/**
 * Railway cron job. Run every 30–60 min:
 *   npx tsx src/jobs/resolveStaleDecisions.ts
 *
 * If a call's 24-hour decision window has passed and one person never
 * decided, staying silent is treated as POP — a match shouldn't stay stuck
 * in limbo forever just because one person went quiet.
 */
import { db } from "../db/client";
import { resolveDecisionIfReady } from "../modules/matches/matches.service";

async function main() {
  const staleCalls = await db.call.findMany({
    where: {
      decisionDeadline: { lte: new Date() },
      match: { status: "PENDING" },
    },
    include: { match: true },
  });

  console.log(`Found ${staleCalls.length} stale decision(s) to resolve.`);

  for (const call of staleCalls) {
    const userADecision = call.userADecision ?? "POP";
    const userBDecision = call.userBDecision ?? "POP";

    await db.call.update({
      where: { id: call.id },
      data: { userADecision, userBDecision },
    });

    await resolveDecisionIfReady(
      call.matchId,
      userADecision,
      userBDecision,
      call.match.userAId,
      call.match.userBId
    );
  }

  await db.$disconnect();
}

main().catch((err) => {
  console.error("resolveStaleDecisions job failed:", err);
  process.exit(1);
});
