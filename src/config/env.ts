import "dotenv/config";
import { z } from "zod";

// Every env var the app needs, in one place. If something's missing or
// malformed, the app refuses to start and tells you exactly what's wrong.
//
// Core vars (DB, JWT, email) are required — nothing works without them.
// Third-party service keys are optional at boot time so the app can still
// run locally before every key is in hand — but each module that needs one
// throws a clear error the moment you actually call it without one set.
const envSchema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),

  JWT_ACCESS_SECRET: z.string().min(32, "JWT_ACCESS_SECRET should be at least 32 characters"),
  JWT_REFRESH_SECRET: z.string().min(32, "JWT_REFRESH_SECRET should be at least 32 characters"),
  ACCESS_TOKEN_TTL: z.string().default("15m"),
  REFRESH_TOKEN_TTL: z.string().default("30d"),

  RESEND_API_KEY: z.string().min(1, "RESEND_API_KEY is required"),
  EMAIL_FROM: z.string().min(1, "EMAIL_FROM is required"),

  // --- Cloudflare R2 (file storage) ---
  R2_ACCOUNT_ID: z.string().default("PLACEHOLDER"),
  R2_ACCESS_KEY_ID: z.string().default("PLACEHOLDER"),
  R2_SECRET_ACCESS_KEY: z.string().default("PLACEHOLDER"),
  R2_BUCKET_NAME: z.string().default("gehtta-uploads"),
  R2_PUBLIC_URL: z.string().default("PLACEHOLDER"),

  // --- Smile ID (ID verification) ---
  SMILE_ID_PARTNER_ID: z.string().default("PLACEHOLDER"),
  SMILE_ID_API_KEY: z.string().default("PLACEHOLDER"),
  SMILE_ID_ENV: z.enum(["sandbox", "production"]).default("sandbox"),
  SMILE_ID_CALLBACK_URL: z.string().default("PLACEHOLDER"),

  // --- Paystack (payments/wallet) ---
  PAYSTACK_SECRET_KEY: z.string().default("PLACEHOLDER"),
  PAYSTACK_PUBLIC_KEY: z.string().default("PLACEHOLDER"),

  // --- Daily.co (voice/video calls) ---
  DAILY_API_KEY: z.string().default("PLACEHOLDER"),
  DAILY_DOMAIN: z.string().default("PLACEHOLDER"),

  PORT: z.coerce.number().default(4000),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  CLIENT_URL: z.string().default("http://localhost:3000"),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("❌ Invalid environment variables:");
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;

/** Throws a clear error if a placeholder key is used for a real call, instead of a confusing third-party API failure. */
export function requireConfigured(value: string, name: string): string {
  if (!value || value === "PLACEHOLDER") {
    throw new Error(
      `${name} is not configured yet — add the real value to your .env before using this feature.`
    );
  }
  return value;
}
