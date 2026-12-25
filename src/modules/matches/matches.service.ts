import { db } from "../../db/client";
import { AppError } from "../../middleware/errorHandler";
import { createCallRoom, createMeetingToken, deleteCallRoom } from "../../lib/daily";
import { createNotification } from "../notifications/notifications.service";
import { callForViewer } from "./reveal";

const CALL_DURATION_SECONDS = 6 * 60; // 6-minute call, per the current product decision
const ROOM_BUFFER_SECONDS = 30 * 60; // extra time after the call so the room doesn't expire mid-flow
const DECISION_WINDOW_MS = 24 * 60 * 60 * 1000; // both people have 24h post-call to decide

function assertParticipant(match: { userAId: string; userBId: string }, userId: string) {
  if (match.userAId !== userId && match.userBId !== userId) {
    throw new AppError("Not part of this match.", 403);
  }
}

function sideOf(match: { userAId: string; userBId: string }, userId: string): "A" | "B" {
  return match.userAId === userId ? "A" : "B";
}

function otherUserId(match: { userAId: string; userBId: string }, userId: string): string {
  return match.userAId === userId ? match.userBId : match.userAId;
}

export async function listMatches(userId: string) {
  const matches = await db.match.findMany({
    where: { OR: [{ userAId: userId }, { userBId: userId }] },
    include: {
      call: true,
      reservation: true,
      userA: { select: { id: true, secretName: true, profilePhotoUrl: true } },
      userB: { select: { id: true, secretName: true, profilePhotoUrl: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  // userA and userB are deliberately not sent as they are, since they carry
  // the photo. Only the other person's name goes out until both have revealed.
  return matches.map(({ userA, userB, call, ...match }) => {
    const other = match.userAId === userId ? userB : userA;
    const bothRevealed = Boolean(call?.userARevealed && call?.userBRevealed);
    return {
      ...match,
      call: call && callForViewer(call, match, userId),
      otherUser: { ...other, profilePhotoUrl: bothRevealed ? other.profilePhotoUrl : null },
    };
  });
}

/** One match as a participant is allowed to see it. */
export async function getMatchForViewer(matchId: string, userId: string) {
  const { call, ...match } = await getMatch(matchId, userId);
  return { ...match, call: call && callForViewer(call, match, userId) };
}

function assertInFuture(time: Date) {
  if (time.getTime() <= Date.now()) {
    throw new AppError("That time has already passed. Pick a later one.", 400);
  }
}

/** Internal use. Holds both people's private choices, so never send it straight to the app. */
export async function getMatch(matchId: string, userId: string) {
  const match = await db.match.findUnique({
    where: { id: matchId },
    include: { call: true, reservation: true },
  });
  if (!match) throw new AppError("Match not found.", 404);
  assertParticipant(match, userId);
  return match;
}

export async function proposeCallTime(matchId: string, userId: string, proposedAt: string) {
  const match = await getMatch(matchId, userId);
  assertInFuture(new Date(proposedAt));

  const call = await db.call.upsert({
    where: { matchId },
    create: { matchId, proposedAt: new Date(proposedAt), proposedByUserId: userId },
    update: { proposedAt: new Date(proposedAt), proposedByUserId: userId },
  });

  await createNotification({
    userId: otherUserId(match, userId),
    type: "CALL_SCHEDULED",
    title: "A time's been proposed",
    body: "Someone you matched with suggested a time to talk. Review it in Matches.",
  });

  return callForViewer(call, match, userId);
}

export async function acceptCallTime(matchId: string, userId: string) {
  const match = await getMatch(matchId, userId);
  const call = await db.call.findUnique({ where: { matchId } });

  if (!call?.proposedAt) throw new AppError("No proposed time to accept.", 400);
  if (call.proposedByUserId === userId) {
    throw new AppError("Wait for the other person to accept — you proposed this time.", 400);
  }

  // Tapping accept twice must not replace the room people are about to join.
  if (call.dailyRoomName && call.scheduledAt?.getTime() === call.proposedAt.getTime()) {
    return callForViewer(call, match, userId);
  }
  assertInFuture(call.proposedAt);

  // Rescheduling: Daily won't create a second room with the same name.
  if (call.dailyRoomName) await deleteCallRoom(call.dailyRoomName);

  const roomExpiresAt = new Date(
    call.proposedAt.getTime() + (CALL_DURATION_SECONDS + ROOM_BUFFER_SECONDS) * 1000
  );
  const room = await createCallRoom(matchId, roomExpiresAt);

  const updated = await db.call.update({
    where: { matchId },
    data: {
      scheduledAt: call.proposedAt,
      dailyRoomName: room.name,
      dailyRoomUrl: room.url,
      reminderSentAt: null, // a rescheduled call needs its own reminder
    },
  });

  await Promise.all(
    [match.userAId, match.userBId].map((uid) =>
      createNotification({
        userId: uid,
        type: "CALL_SCHEDULED",
        title: "Call confirmed",
        body: `Your call is set for ${call.proposedAt!.toLocaleString()}.`,
      })
    )
  );

  return callForViewer(updated, match, userId);
}

export async function getCallJoinInfo(matchId: string, userId: string) {
  const match = await getMatch(matchId, userId);
  const call = await db.call.findUnique({ where: { matchId } });

  if (!call?.dailyRoomName) throw new AppError("Call hasn't been scheduled yet.", 400);

  const token = await createMeetingToken(call.dailyRoomName, userId);
  return { roomUrl: call.dailyRoomUrl, token };
}

export async function startCall(matchId: string, userId: string) {
  const match = await getMatch(matchId, userId);
  await db.call.update({
    where: { matchId },
    data: { startedAt: new Date(), status: "IN_PROGRESS" },
  });
  return { message: "Call started." };
}

export async function endCall(matchId: string, userId: string) {
  const match = await getMatch(matchId, userId);
  await db.call.update({
    where: { matchId },
    data: {
      endedAt: new Date(),
      status: "ENDED",
      decisionDeadline: new Date(Date.now() + DECISION_WINDOW_MS),
    },
  });
  return { message: "Call ended." };
}

export async function submitReveal(matchId: string, userId: string) {
  const match = await getMatch(matchId, userId);
  const side = sideOf(match, userId);

  const call = await db.call.update({
    where: { matchId },
    data: side === "A" ? { userARevealed: true } : { userBRevealed: true },
  });

  const bothRevealed = call.userARevealed && call.userBRevealed;

  if (bothRevealed) {
    await Promise.all(
      [match.userAId, match.userBId].map((uid) =>
        createNotification({
          userId: uid,
          type: "GENERAL",
          title: "You both revealed",
          body: "You can now see each other. Enjoy the conversation.",
        })
      )
    );
  }

  return { bothRevealed };
}

export async function submitDecision(matchId: string, userId: string, decision: "MATCH" | "POP") {
  const match = await getMatch(matchId, userId);
  const side = sideOf(match, userId);

  const call = await db.call.update({
    where: { matchId },
    data: side === "A" ? { userADecision: decision } : { userBDecision: decision },
  });

  return resolveDecisionIfReady(matchId, call.userADecision, call.userBDecision, match.userAId, match.userBId);
}

/** Shared by the decision endpoint and the deadline cron job — same resolution logic either way. */
export async function resolveDecisionIfReady(
  matchId: string,
  userADecision: "MATCH" | "POP" | null,
  userBDecision: "MATCH" | "POP" | null,
  userAId: string,
  userBId: string
) {
  if (!userADecision || !userBDecision) {
    return { resolved: false };
  }

  const bothMatched = userADecision === "MATCH" && userBDecision === "MATCH";
  const finalStatus = bothMatched ? "MATCHED" : "POPPED";

  await db.match.update({ where: { id: matchId }, data: { status: finalStatus } });

  if (bothMatched) {
    await Promise.all(
      [userAId, userBId].map((uid) =>
        createNotification({
          userId: uid,
          type: "MATCH_FOUND",
          title: "It's a match!",
          body: "You both chose to move forward. Time to pick a restaurant.",
        })
      )
    );
  }

  return { resolved: true, status: finalStatus };
}
