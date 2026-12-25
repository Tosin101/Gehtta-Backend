import crypto from "crypto";
import jwt from "jsonwebtoken";
import { env } from "../config/env";

export type AccessTokenPayload = { userId: string };

export function signAccessToken(payload: AccessTokenPayload) {
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, { expiresIn: env.ACCESS_TOKEN_TTL as any });
}

export function signRefreshToken(payload: AccessTokenPayload) {
  // jwtid makes every token unique, even two issued in the same second.
  return jwt.sign(payload, env.JWT_REFRESH_SECRET, {
    expiresIn: env.REFRESH_TOKEN_TTL as any,
    jwtid: crypto.randomUUID(),
  });
}

/**
 * Fingerprint of a refresh token, which is what gets stored in the database.
 *
 * This is SHA-256 rather than bcrypt on purpose. bcrypt only reads the first
 * 72 bytes, and every token for the same user starts with the same 72 bytes,
 * so bcrypt treated old, replaced tokens as if they were still the current one.
 */
export function hashRefreshToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  return jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenPayload;
}

export function verifyRefreshToken(token: string): AccessTokenPayload {
  return jwt.verify(token, env.JWT_REFRESH_SECRET) as AccessTokenPayload;
}
