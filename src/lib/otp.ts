import crypto from "crypto";
import bcrypt from "bcryptjs";

const OTP_TTL_MINUTES = 10;
const MAX_OTP_ATTEMPTS = 5;

/** Generates a random 6-digit code, e.g. "042817". */
export function generateOtp(): string {
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, "0");
}

export async function hashOtp(code: string): Promise<string> {
  return bcrypt.hash(code, 10);
}

export async function compareOtp(code: string, hash: string): Promise<boolean> {
  return bcrypt.compare(code, hash);
}

export function otpExpiryDate(): Date {
  return new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000);
}

export function isOtpExpired(expiresAt: Date | null): boolean {
  if (!expiresAt) return true;
  return expiresAt.getTime() < Date.now();
}

export { MAX_OTP_ATTEMPTS };
