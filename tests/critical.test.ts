import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, describe, test } from "node:test";
import {
  api, balanceOf, createEvent, createMatch, createUser, daily, db, naira, paystack, shutDown, yearsAgo,
} from "./setup";
import { expireReservation } from "../src/modules/matches/dates.service";

after(shutDown);

const table = (price: number, extra = {}) => ({
  restaurantName: "Ile Garden",
  restaurantAddress: "Lagos",
  costPerPersonKobo: naira(price),
  ...extra,
});
const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();

describe("1. Refunds can't create money", () => {
  test("the price can't be changed once someone has paid, and cancelling returns only what was paid", async () => {
    const { a, b, match } = await createMatch();
    const url = `/matches/${match.id}/reservation`;

    assert.equal((await api("POST", url, a.id, table(1000))).status, 201);
    assert.equal((await api("POST", `${url}/confirm`, a.id)).status, 200);
    assert.equal(await balanceOf(a.id), naira(4000));

    assert.equal((await api("POST", url, a.id, table(500_000))).status, 409);
    assert.equal((await api("POST", url, b.id, table(500_000))).status, 409);

    assert.equal((await api("POST", `${url}/cancel`, a.id)).status, 200);
    assert.equal(await balanceOf(a.id), naira(5000));
    assert.equal(await balanceOf(b.id), naira(5000));
  });

  test("a new table can be picked and paid for after cancelling", async () => {
    const { a, b, match } = await createMatch();
    const url = `/matches/${match.id}/reservation`;
    await api("POST", url, a.id, table(1000));
    await api("POST", `${url}/confirm`, a.id);
    await api("POST", `${url}/cancel`, b.id);

    const again = await api("POST", url, b.id, table(2000));
    assert.equal(again.body.status, "PENDING");
    await api("POST", `${url}/confirm`, a.id);
    const done = await api("POST", `${url}/confirm`, b.id);
    assert.equal(done.body.status, "RESERVED");
    assert.equal(await balanceOf(a.id), naira(3000));
    assert.equal(await balanceOf(b.id), naira(3000));
  });
});

describe("2. Nobody is refunded or charged twice", () => {
  test("cancelling after expiry doesn't refund again", async () => {
    const { a, match } = await createMatch();
    const url = `/matches/${match.id}/reservation`;
    const { body } = await api("POST", url, a.id, table(1000));
    await api("POST", `${url}/confirm`, a.id);
    await db.dateReservation.update({ where: { id: body.id }, data: { expiresAt: new Date(0) } });

    await expireReservation(body.id);
    await expireReservation(body.id);
    assert.equal(await balanceOf(a.id), naira(5000));

    assert.equal((await api("POST", `${url}/cancel`, a.id)).status, 409);
    assert.equal(await balanceOf(a.id), naira(5000));
  });

  test("many cancels at the same moment refund once", async () => {
    const { a, b, match } = await createMatch();
    const url = `/matches/${match.id}/reservation`;
    await api("POST", url, a.id, table(1000));
    await api("POST", `${url}/confirm`, a.id);
    await api("POST", `${url}/confirm`, b.id);
    await Promise.all(Array.from({ length: 8 }, (_, i) => api("POST", `${url}/cancel`, i % 2 ? a.id : b.id)));
    assert.equal(await balanceOf(a.id), naira(5000));
    assert.equal(await balanceOf(b.id), naira(5000));
  });

  test("many confirms at the same moment charge once, and both people end up reserved", async () => {
    const { a, b, match } = await createMatch();
    const url = `/matches/${match.id}/reservation`;
    await api("POST", url, a.id, table(2000));
    await Promise.all(Array.from({ length: 8 }, (_, i) => api("POST", `${url}/confirm`, i % 2 ? a.id : b.id)));
    assert.equal(await balanceOf(a.id), naira(3000));
    assert.equal(await balanceOf(b.id), naira(3000));
    assert.equal((await api("GET", url, a.id)).body.status, "RESERVED");
  });

  test("one wallet can't pay for two dates it can only afford one of", async () => {
    const { a, match } = await createMatch(naira(5000));
    const other = await createUser({ gender: "MALE" });
    const second = await db.match.create({
      data: { eventId: crypto.randomUUID(), userAId: a.id, userBId: other.id, status: "MATCHED" },
    });
    for (const id of [match.id, second.id]) await api("POST", `/matches/${id}/reservation`, a.id, table(3000));

    const results = await Promise.all(
      [match.id, second.id].map((id) => api("POST", `/matches/${id}/reservation/confirm`, a.id))
    );
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 402]);
    assert.equal(await balanceOf(a.id), naira(2000));
  });

  test("a table can't be cancelled for a refund after the date has happened", async () => {
    const { a, b, match } = await createMatch();
    const url = `/matches/${match.id}/reservation`;
    await api("POST", url, a.id, table(1000, { scheduledAt: inHours(24) }));
    await api("POST", `${url}/confirm`, a.id);
    await api("POST", `${url}/confirm`, b.id);
    await db.dateReservation.update({ where: { matchId: match.id }, data: { scheduledAt: new Date(0) } });
    assert.equal((await api("POST", `${url}/cancel`, a.id)).status, 409);
    assert.equal(await balanceOf(a.id), naira(4000));
  });

  const topUp = async (paidKobo: number) => {
    const user = await createUser();
    const reference = `topup-${crypto.randomUUID()}`;
    await db.walletTransaction.create({
      data: { userId: user.id, type: "TOPUP", amountKobo: naira(1000), reference },
    });
    paystack.amounts.set(reference, paidKobo);
    const event = { event: "charge.success", data: { reference } };
    const signature = crypto.createHmac("sha512", "test-paystack").update(JSON.stringify(event)).digest("hex");
    await Promise.all(
      Array.from({ length: 6 }, () =>
        api("POST", "/wallet/webhook", undefined, event, { "x-paystack-signature": signature })
      )
    );
    return balanceOf(user.id);
  };

  test("a repeated Paystack message credits the wallet once", async () => {
    assert.equal(await topUp(naira(1000)), naira(1000));
  });

  test("a top-up that was only partly paid isn't credited", async () => {
    assert.equal(await topUp(naira(10)), 0);
  });
});

describe("3. Call rooms last until the call", () => {
  test("a call booked for tomorrow has a room that is still open tomorrow", async () => {
    const { a, b, match } = await createMatch(0, "PENDING");
    const when = inHours(24);
    await api("POST", `/matches/${match.id}/call/propose`, a.id, { proposedAt: when });
    assert.equal((await api("POST", `/matches/${match.id}/call/accept`, b.id)).status, 200);
    const callEnds = new Date(when).getTime() / 1000 + 6 * 60;
    assert.ok(daily.rooms.get(`gehtta-match-${match.id}`)! > callEnds);
  });

  test("a call can be moved, and accepting twice keeps the same room", async () => {
    const { a, b, match } = await createMatch(0, "PENDING");
    const accept = () => api("POST", `/matches/${match.id}/call/accept`, b.id);
    await api("POST", `/matches/${match.id}/call/propose`, a.id, { proposedAt: inHours(24) });
    await accept();
    const before = daily.created;
    assert.equal((await accept()).status, 200);
    assert.equal(daily.created, before);

    const later = inHours(72);
    await api("POST", `/matches/${match.id}/call/propose`, a.id, { proposedAt: later });
    assert.equal((await accept()).status, 200);
    assert.ok(daily.rooms.get(`gehtta-match-${match.id}`)! > new Date(later).getTime() / 1000);
  });

  test("a time in the past is refused", async () => {
    const { a, match } = await createMatch(0, "PENDING");
    const past = await api("POST", `/matches/${match.id}/call/propose`, a.id, { proposedAt: inHours(-1) });
    assert.equal(past.status, 400);
  });
});

describe("4. Replaced sessions stop working", () => {
  test("an old refresh token is refused, the new one works, and signing out ends it", async () => {
    const bcrypt = (await import("bcryptjs")).default;
    const user = await createUser({ passwordHash: await bcrypt.hash("password123", 4) });
    const first = (await api("POST", "/auth/login", undefined, { email: user.email, password: "password123" })).body;
    const refresh = (refreshToken: string) => api("POST", "/auth/refresh", undefined, { refreshToken });

    const second = await refresh(first.refreshToken);
    assert.equal(second.status, 200);
    assert.equal((await refresh(first.refreshToken)).status, 401);

    const third = await refresh(second.body.refreshToken);
    assert.equal(third.status, 200);
    assert.equal((await api("POST", "/auth/logout", user.id)).status, 200);
    assert.equal((await refresh(third.body.refreshToken)).status, 401);
  });
});

describe("5. Photos and private choices stay hidden until both reveal", () => {
  test("nothing leaks before, and both can see after", async () => {
    const { a, b, match } = await createMatch(0, "PENDING");
    const event = await createEvent(a.id);
    await db.eventGuest.create({ data: { eventId: event.id, userId: b.id, gender: "MALE" } });
    await api("POST", "/circle/posts", b.id, { content: "Hello" });
    await api("POST", `/matches/${match.id}/call/propose`, a.id, { proposedAt: inHours(2) });
    await api("POST", `/matches/${match.id}/call/accept`, b.id);

    const everythingASees = async () =>
      JSON.stringify(
        await Promise.all(
          ["/matches", `/matches/${match.id}`, `/events/${event.id}`, "/events", `/users/${b.id}/public`, "/circle/posts"].map(
            (path) => api("GET", path, a.id).then((r) => (assert.equal(r.status, 200, path), r.body))
          )
        )
      );
    const photo = `SECRET-${b.id}`;

    assert.ok(!(await everythingASees()).includes(photo));

    await api("POST", `/matches/${match.id}/reveal`, b.id);
    const oneSided = await everythingASees();
    assert.ok(!oneSided.includes(photo));
    assert.ok(!/user[AB](Revealed|Decision)/.test(oneSided), "the other person's choice leaked");

    await api("POST", `/matches/${match.id}/reveal`, a.id);
    assert.ok((await api("GET", `/users/${b.id}/public`, a.id)).body.profilePhotoUrl.includes(photo));
    assert.ok((await api("GET", "/matches", a.id)).body.matches[0].otherUser.profilePhotoUrl.includes(photo));

    const stranger = await createUser();
    assert.equal((await api("GET", `/users/${b.id}/public`, stranger.id)).body.profilePhotoUrl, null);
  });
});

describe("6. Only verified adults can meet people", () => {
  const join = async (overrides: Record<string, unknown>) => {
    const event = await createEvent((await createUser()).id);
    return (await api("POST", `/events/${event.id}/join`, (await createUser(overrides)).id)).status;
  };

  test("joining an event needs 18+ and a verified ID", async () => {
    assert.equal(await join({}), 201);
    assert.equal(await join({ dateOfBirth: yearsAgo(18) }), 201); // 18 today
    assert.equal(await join({ dateOfBirth: yearsAgo(18, 1) }), 403); // 18 tomorrow
    assert.equal(await join({ dateOfBirth: null }), 403);
    for (const idVerificationStatus of ["UNSUBMITTED", "PENDING", "FAILED"]) {
      assert.equal(await join({ idVerificationStatus }), 403, idVerificationStatus);
    }
  });

  test("hosting and rating need it too", async () => {
    const user = await createUser({ idVerificationStatus: "UNSUBMITTED" });
    const other = await createUser({ gender: "MALE" });
    const details = {
      tier: "CLASSIC", title: "My night", venueName: "Venue", venueAddress: "Lagos Island",
      scheduledAt: inHours(48), maleSeatsTotal: 6, femaleSeatsTotal: 6,
    };
    assert.equal((await api("POST", "/events", user.id, details)).status, 403);
    assert.equal((await api("POST", "/events", other.id, details)).status, 201);

    const event = await createEvent(other.id);
    const rating = { rateeId: other.id, score: 8, traits: [] };
    assert.equal((await api("POST", `/events/${event.id}/ratings`, user.id, rating)).status, 403);
  });

  test("an under-18 birthday is refused, and it can't be changed after the ID check", async () => {
    const day = (d: Date) => d.toISOString().slice(0, 10);
    const fresh = await createUser({ dateOfBirth: null, idVerificationStatus: "UNSUBMITTED" });
    assert.equal((await api("PATCH", "/users/me", fresh.id, { dateOfBirth: day(yearsAgo(17)) })).status, 400);
    assert.equal((await api("PATCH", "/users/me", fresh.id, { dateOfBirth: day(yearsAgo(25)) })).status, 200);

    const verified = await createUser();
    assert.equal((await api("PATCH", "/users/me", verified.id, { dateOfBirth: day(yearsAgo(40)) })).status, 409);
    assert.equal((await api("PATCH", "/users/me", verified.id, { bio: "Hi" })).status, 200);
    assert.equal((await api("POST", "/users/me/id-verification/start", verified.id)).status, 409);
  });
});
