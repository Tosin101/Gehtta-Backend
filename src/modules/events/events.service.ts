import { db } from "../../db/client";
import { AppError } from "../../middleware/errorHandler";
import { createNotification } from "../notifications/notifications.service";
import { assertCanMeetPeople } from "../../lib/access";
import { ageOn } from "../../lib/age";

const ONE_MONTH_MS = 30 * 24 * 60 * 60 * 1000;

// PLACEHOLDER threshold — "what rating counts as real mutual interest" is a
// product decision, not something to bury silently in backend logic. 7/10
// is a reasonable starting point, worth revisiting with real event data.
const MUTUAL_MATCH_THRESHOLD = 7;

export async function createEvent(hostId: string, data: {
  tier: string;
  title: string;
  venueName: string;
  venueAddress: string;
  latitude?: number;
  longitude?: number;
  scheduledAt: string;
  maleSeatsTotal: number;
  femaleSeatsTotal: number;
  minAge?: number;
  maxAge?: number;
  priceKobo: number;
  isStrictInnerCircle: boolean;
}) {
  const host = await db.user.findUnique({ where: { id: hostId } });
  if (!host) throw new AppError("User not found.", 404);
  assertCanMeetPeople(host);

  if (host.lastEventCreatedAt) {
    const elapsed = Date.now() - host.lastEventCreatedAt.getTime();
    if (elapsed < ONE_MONTH_MS) {
      const nextEligible = new Date(host.lastEventCreatedAt.getTime() + ONE_MONTH_MS);
      throw new AppError(
        `You can host again on ${nextEligible.toDateString()}. You can still view and edit your existing event until then.`,
        429
      );
    }
  }

  const event = await db.event.create({
    data: {
      hostId,
      tier: data.tier as any,
      title: data.title,
      venueName: data.venueName,
      venueAddress: data.venueAddress,
      latitude: data.latitude,
      longitude: data.longitude,
      scheduledAt: new Date(data.scheduledAt),
      totalSeats: data.maleSeatsTotal + data.femaleSeatsTotal,
      maleSeatsTotal: data.maleSeatsTotal,
      femaleSeatsTotal: data.femaleSeatsTotal,
      minAge: data.minAge,
      maxAge: data.maxAge,
      priceKobo: data.priceKobo,
      isStrictInnerCircle: data.isStrictInnerCircle,
    },
  });

  await db.user.update({ where: { id: hostId }, data: { lastEventCreatedAt: new Date() } });

  return event;
}

export async function listEvents(userId: string) {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError("User not found.", 404);

  const events = await db.event.findMany({
    where: {
      status: { in: ["UPCOMING", "FULL"] },
      scheduledAt: { gte: new Date() },
    },
    include: { guests: true },
    orderBy: { scheduledAt: "asc" },
  });

  // Eligibility (age/income for tiers like Match-Make) is filtered here
  // rather than trusting the frontend to only show eligible events.
  return events
    .map((event) => attachSeatCounts(event))
    .filter((event) => isEligible(event, user));
}

export async function getEvent(eventId: string) {
  const event = await db.event.findUnique({
    where: { id: eventId },
    // No photos here: guests are secret names only until a match reveals.
    include: { guests: { include: { user: { select: { id: true, secretName: true } } } } },
  });
  if (!event) throw new AppError("Event not found.", 404);
  return attachSeatCounts(event);
}

export async function joinEvent(eventId: string, userId: string) {
  const [event, user] = await Promise.all([
    db.event.findUnique({ where: { id: eventId }, include: { guests: true } }),
    db.user.findUnique({ where: { id: userId } }),
  ]);
  if (!event) throw new AppError("Event not found.", 404);
  if (!user) throw new AppError("User not found.", 404);
  if (!user.gender) throw new AppError("Complete your profile before joining an event.", 400);
  assertCanMeetPeople(user);

  if (event.guests.some((g) => g.userId === userId)) {
    throw new AppError("You've already joined this event.", 409);
  }

  const seatsTaken = event.guests.filter((g) => g.gender === user.gender).length;
  const seatsTotal = user.gender === "MALE" ? event.maleSeatsTotal : event.femaleSeatsTotal;
  if (seatsTaken >= seatsTotal) {
    throw new AppError("No seats left for your gender on this event.", 409);
  }

  // Joining before the event starts -> waiting room. Joining once it's
  // already live -> straight into the rating session, matching the
  // frontend's Join -> Waiting Room / Start Rating behavior.
  const hasStarted = new Date() >= event.scheduledAt;

  const guest = await db.eventGuest.create({
    data: {
      eventId,
      userId,
      gender: user.gender,
      status: hasStarted ? "ATTENDED" : "WAITING",
    },
  });

  return { ...guest, hasStarted };
}

export async function submitRating(
  eventId: string,
  raterId: string,
  rateeId: string,
  score: number,
  traits: string[]
) {
  if (raterId === rateeId) throw new AppError("You can't rate yourself.", 400);

  const rater = await db.user.findUnique({ where: { id: raterId } });
  if (!rater) throw new AppError("User not found.", 404);
  assertCanMeetPeople(rater);

  const [raterGuest, rateeGuest] = await Promise.all([
    db.eventGuest.findUnique({ where: { eventId_userId: { eventId, userId: raterId } } }),
    db.eventGuest.findUnique({ where: { eventId_userId: { eventId, userId: rateeId } } }),
  ]);

  if (!raterGuest || !rateeGuest) {
    throw new AppError("Both people must be guests at this event.", 400);
  }
  if (raterGuest.gender === rateeGuest.gender) {
    throw new AppError("Ratings only go between opposite genders at Gehtta events.", 400);
  }

  const rating = await db.eventRating.upsert({
    where: { eventId_raterId_rateeId: { eventId, raterId, rateeId } },
    create: { eventId, raterId, rateeId, score, traits },
    update: { score, traits },
  });

  await maybeCreateMatch(eventId, raterId, rateeId);
  return rating;
}

/** Checks whether both people rated each other highly enough to count as a mutual match. */
async function maybeCreateMatch(eventId: string, userAId: string, userBId: string) {
  const [aToB, bToA] = await Promise.all([
    db.eventRating.findUnique({ where: { eventId_raterId_rateeId: { eventId, raterId: userAId, rateeId: userBId } } }),
    db.eventRating.findUnique({ where: { eventId_raterId_rateeId: { eventId, raterId: userBId, rateeId: userAId } } }),
  ]);

  if (!aToB || !bToA) return; // both haven't rated each other yet
  if (aToB.score < MUTUAL_MATCH_THRESHOLD || bToA.score < MUTUAL_MATCH_THRESHOLD) return;

  // Order doesn't matter for who's "A" vs "B" — sort so the unique
  // constraint can't be dodged by swapping the order of the two IDs.
  const [firstId, secondId] = [userAId, userBId].sort();

  const existing = await db.match.findUnique({
    where: { eventId_userAId_userBId: { eventId, userAId: firstId, userBId: secondId } },
  });
  if (existing) return;

  // PENDING here means "mutually interested, can schedule a call" — this is
  // distinct from the post-call Match/Pop decision, which is what actually
  // sets status to MATCHED or POPPED. Same enum, two different moments.
  await db.match.create({
    data: { eventId, userAId: firstId, userBId: secondId, status: "PENDING" },
  });

  await Promise.all([
    createNotification({
      userId: firstId,
      type: "MATCH_FOUND",
      title: "You matched with someone",
      body: "Someone you rated highly rated you back. Head to Matches to see them.",
    }),
    createNotification({
      userId: secondId,
      type: "MATCH_FOUND",
      title: "You matched with someone",
      body: "Someone you rated highly rated you back. Head to Matches to see them.",
    }),
  ]);
}

function attachSeatCounts(event: any) {
  const maleGuests = event.guests.filter((g: any) => g.gender === "MALE").length;
  const femaleGuests = event.guests.filter((g: any) => g.gender === "FEMALE").length;

  return {
    ...event,
    maleSeatsLeft: event.maleSeatsTotal - maleGuests,
    femaleSeatsLeft: event.femaleSeatsTotal - femaleGuests,
  };
}

function isEligible(event: any, user: { dateOfBirth: Date | null; incomeBracket: string | null }): boolean {
  if (event.tier !== "MATCH_MAKE") return true; // only Match-Make has extra eligibility rules so far

  if (event.minAge || event.maxAge) {
    if (!user.dateOfBirth) return false;
    const age = ageOn(user.dateOfBirth);
    if (event.minAge && age < event.minAge) return false;
    if (event.maxAge && age > event.maxAge) return false;
  }

  // Match-Make's income floor, per earlier product discussion: above ₦100,000/month.
  if (user.incomeBracket === "BELOW_100K") return false;

  return true;
}
