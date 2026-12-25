import { env, requireConfigured } from "../config/env";

const DAILY_BASE_URL = "https://api.daily.co/v1";

function authHeader() {
  const key = requireConfigured(env.DAILY_API_KEY, "DAILY_API_KEY");
  return { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
}

/**
 * Creates a private video room for one match's call. The room auto-expires
 * (Daily deletes it) so we don't accumulate abandoned rooms. `expiresAt` must be
 * worked out from the SCHEDULED call time, not from now, or a call booked for
 * tomorrow would find its room already gone.
 */
export async function createCallRoom(matchId: string, expiresAt: Date) {
  const response = await fetch(`${DAILY_BASE_URL}/rooms`, {
    method: "POST",
    headers: authHeader(),
    body: JSON.stringify({
      name: `gehtta-match-${matchId}`,
      privacy: "private",
      properties: {
        exp: Math.floor(expiresAt.getTime() / 1000),
        max_participants: 2,
        enable_screenshare: false,
        enable_chat: false,
        eject_at_room_exp: true,
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`Daily.co room creation failed: ${response.status} ${await response.text()}`);
  }

  const json = (await response.json()) as { name: string; url: string };
  return json;
}

/**
 * Private rooms need a signed token per participant — this is what actually
 * lets a specific user join, rather than the raw room URL being enough on its own.
 */
export async function createMeetingToken(roomName: string, userId: string) {
  const response = await fetch(`${DAILY_BASE_URL}/meeting-tokens`, {
    method: "POST",
    headers: authHeader(),
    body: JSON.stringify({
      properties: {
        room_name: roomName,
        user_id: userId,
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`Daily.co token creation failed: ${response.status} ${await response.text()}`);
  }

  const json = (await response.json()) as { token: string };
  return json.token;
}

export async function deleteCallRoom(roomName: string) {
  await fetch(`${DAILY_BASE_URL}/rooms/${roomName}`, {
    method: "DELETE",
    headers: authHeader(),
  });
}
