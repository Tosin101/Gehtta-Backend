import crypto from "crypto";
import { env, requireConfigured } from "../config/env";

/**
 * MetaMap's real integration model: their SDK widget runs on the
 * FRONTEND to capture the document/selfie — this backend never receives
 * or stores the raw document image directly. This function just hands
 * the frontend what it needs to launch that widget.
 *
 * `clientId` and `flowId` are meant to be public (they're embedded
 * directly in frontend code by design, same as a Stripe publishable
 * key) — `METAMAP_CLIENT_SECRET` is never returned here and stays
 * backend-only.
 *
 * `metadata.userId` is what lets the webhook (below) know which Gehtta
 * user a given verification result belongs to, since MetaMap echoes
 * back whatever metadata you attach when the verification is created.
 */
export function getVerificationConfig(userId: string) {
  const clientId = requireConfigured(env.METAMAP_CLIENT_ID, "METAMAP_CLIENT_ID");
  const flowId = requireConfigured(env.METAMAP_FLOW_ID, "METAMAP_FLOW_ID");

  return {
    clientId,
    flowId,
    metadata: { userId },
  };
}

/**
 * BEST-EFFORT signature check — I could not confirm MetaMap's exact
 * webhook header name/algorithm from their public docs (the industry-wide
 * pattern of "HMAC-SHA256 over the raw body, hex digest, sent in an
 * X-Signature-style header" is what's implemented here, matching what
 * most webhook providers — including MetaMap's own older Mati docs — use).
 * CONFIRM this against MetaMap's dashboard docs once you configure the
 * real webhook URL, under Integration -> Webhooks -> HMAC Verification,
 * before relying on this in production. If their header name differs,
 * only the header name below needs to change — the HMAC logic itself
 * is standard regardless of provider.
 */
export function verifyWebhookSignature(rawBody: Buffer, signatureHeader: string | undefined) {
  if (!signatureHeader) return false;

  const secret = requireConfigured(env.METAMAP_WEBHOOK_SECRET, "METAMAP_WEBHOOK_SECRET");
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");

  // Strip an optional "sha256=" prefix some providers add, so this works
  // whether MetaMap sends the raw hex or a prefixed value.
  const provided = signatureHeader.replace(/^sha256=/, "");

  if (provided.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
}

/**
 * MetaMap's webhook payload shape, loosely typed on purpose. Since the
 * exact field names weren't confirmed against a live payload, this parses
 * defensively (optional chaining, no strict schema) rather than risk
 * rejecting a real webhook because of a guessed-wrong field name. Log the
 * raw payload the first time a real webhook arrives and tighten this up
 * once you've seen the actual shape.
 */
export type MetamapWebhookPayload = {
  eventName?: string;
  verification?: { id?: string; status?: string };
  metadata?: { userId?: string };
  [key: string]: unknown;
};

/** Maps MetaMap's status language to our own IdVerificationStatus enum — adjust once real payloads confirm their exact wording. */
export function interpretVerificationStatus(payload: MetamapWebhookPayload): "VERIFIED" | "FAILED" | "PENDING" {
  const status = (payload.verification?.status ?? "").toLowerCase();

  if (["verified", "completed", "approved"].includes(status)) return "VERIFIED";
  if (["rejected", "failed", "declined"].includes(status)) return "FAILED";
  return "PENDING"; // covers "review needed" and anything not yet final
}
