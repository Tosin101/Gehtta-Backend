/**
 * Shared test helpers. Tests run against a real Postgres database, set with
 * TEST_DATABASE_URL, and never your real one. Outside services (Daily,
 * Paystack, Resend) are faked, so no emails, calls or charges are ever made.
 */
import crypto from "crypto";
import type { AddressInfo } from "net";

if (!process.env.TEST_DATABASE_URL) {
  console.error("Set TEST_DATABASE_URL to an empty test database first. See 'Tests' in the README.");
  process.exit(1);
}

Object.assign(process.env, {
  DATABASE_URL: process.env.TEST_DATABASE_URL,
  NODE_ENV: "test",
  JWT_ACCESS_SECRET: "test-access-secret-".padEnd(40, "x"),
  JWT_REFRESH_SECRET: "test-refresh-secret-".padEnd(40, "x"),
  RESEND_API_KEY: "re_test",
  EMAIL_FROM: "Gehtta <test@example.com>",
  DAILY_API_KEY: "test",
  PAYSTACK_SECRET_KEY: "test-paystack",
  METAMAP_CLIENT_ID: "test",
  METAMAP_FLOW_ID: "test",
  SKIP_ID_CHECK_FOR_TESTING: "false",
});

// ---------- Fake outside services ----------

export const daily = { rooms: new Map<string, number>(), created: 0 };
export const paystack = { amounts: new Map<string, number>() };

const realFetch = globalThis.fetch;
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

globalThis.fetch = async (input: any, init?: any) => {
  const url = String(input?.url ?? input);

  if (url.startsWith("https://api.daily.co/v1/rooms")) {
    if (init?.method === "DELETE") {
      daily.rooms.delete(url.split("/").pop()!);
      return json({ deleted: true });
    }
    const body = JSON.parse(init.body);
    // The real Daily refuses a second room with the same name.
    if (daily.rooms.has(body.name)) return json({ error: "already exists" }, 400);
    daily.rooms.set(body.name, body.properties.exp);
    daily.created += 1;
    return json({ name: body.name, url: `https://example.daily.co/${body.name}` });
  }
  if (url.startsWith("https://api.paystack.co/transaction/verify/")) {
    const reference = url.split("/").pop()!;
    return json({ data: { status: "success", amount: paystack.amounts.get(reference), reference } });
  }
  if (url.startsWith("http://127.0.0.1")) return realFetch(input, init);
  if (url.includes("resend.com")) return json({ id: "email" });
  throw new Error(`Test tried to reach ${url}`);
};

// ---------- App ----------

/* eslint-disable @typescript-eslint/no-require-imports */
export const { db } = require("../src/db/client") as typeof import("../src/db/client");
const { app } = require("../src/app") as typeof import("../src/app");
const { signAccessToken } = require("../src/lib/jwt") as typeof import("../src/lib/jwt");

const server = app.listen(0, "127.0.0.1");
const ready = new Promise<void>((resolve) => server.once("listening", () => resolve()));

export async function api(method: string, path: string, userId?: string, body?: unknown, headers = {}) {
  await ready;
  const { port } = server.address() as AddressInfo;
  const response = await realFetch(`http://127.0.0.1:${port}/api${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(userId ? { Authorization: `Bearer ${signAccessToken({ userId })}` } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let data: any = text;
  try {
    data = JSON.parse(text);
  } catch {
    // some endpoints reply with plain text
  }
  return { status: response.status, body: data };
}

export async function shutDown() {
  server.closeAllConnections();
  server.close();
  await db.$disconnect();
}

// ---------- Test data ----------

export const naira = (amount: number) => amount * 100;

export function yearsAgo(years: number, extraDays = 0) {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear() - years, now.getUTCMonth(), now.getUTCDate() + extraDays));
}

export function createUser(overrides: Record<string, unknown> = {}) {
  const id = crypto.randomUUID();
  return db.user.create({
    data: {
      id,
      email: `${id}@example.com`,
      passwordHash: "x",
      isVerified: true,
      secretName: `name-${id}`,
      gender: "FEMALE",
      dateOfBirth: yearsAgo(28),
      idVerificationStatus: "VERIFIED",
      profilePhotoUrl: `https://photos.example.com/SECRET-${id}.jpg`,
      ...overrides,
    } as any,
  });
}

export async function createMatch(balance = naira(5000), status: "PENDING" | "MATCHED" = "MATCHED") {
  const a = await createUser({ gender: "FEMALE", walletBalanceKobo: balance });
  const b = await createUser({ gender: "MALE", walletBalanceKobo: balance });
  const match = await db.match.create({
    data: { eventId: crypto.randomUUID(), userAId: a.id, userBId: b.id, status },
  });
  return { a, b, match };
}

export async function createEvent(hostId: string, overrides: Record<string, unknown> = {}) {
  return db.event.create({
    data: {
      hostId,
      tier: "CLASSIC",
      title: "Friday Circle",
      venueName: "Venue",
      venueAddress: "Lagos",
      scheduledAt: new Date(Date.now() + 86_400_000),
      totalSeats: 12,
      maleSeatsTotal: 6,
      femaleSeatsTotal: 6,
      ...overrides,
    } as any,
  });
}

export async function balanceOf(userId: string) {
  return (await db.user.findUniqueOrThrow({ where: { id: userId } })).walletBalanceKobo;
}
