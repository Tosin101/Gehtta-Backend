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

  // --- MetaMap (ID verification) ---
  // Client ID + secret come from MetaMap's dashboard immediately on signup.
  // Flow ID comes from creating a "Flow" (verification policy) in their
  // dashboard. Webhook secret is one YOU set when configuring the webhook
  // URL under Integration -> Webhooks — it doesn't exist until you do that.
  METAMAP_CLIENT_ID: z.string().default("PLACEHOLDER"),
  METAMAP_CLIENT_SECRET: z.string().default("PLACEHOLDER"),
  METAMAP_FLOW_ID: z.string().default("PLACEHOLDER"),
  METAMAP_WEBHOOK_SECRET: z.string().default("PLACEHOLDER"),

  // --- Paystack (payments/wallet) ---
  PAYSTACK_SECRET_KEY: z.string().default("PLACEHOLDER"),
  PAYSTACK_PUBLIC_KEY: z.string().default("PLACEHOLDER"),

  // --- Daily.co (voice/video calls) ---
  DAILY_API_KEY: z.string().default("PLACEHOLDER"),
  DAILY_DOMAIN: z.string().default("PLACEHOLDER"),

  PORT: z.coerce.number().default(4000),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  CLIENT_URL: z.string().default("http://localhost:3000"),

  // Lets you test events locally before MetaMap is set up. The 18+ rule still
  // applies. The app refuses to start with this on in production.
  SKIP_ID_CHECK_FOR_TESTING: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
}).refine((e) => !(e.SKIP_ID_CHECK_FOR_TESTING && e.NODE_ENV === "production"), {
  message: "SKIP_ID_CHECK_FOR_TESTING can't be true in production",
  path: ["SKIP_ID_CHECK_FOR_TESTING"],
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
