import crypto from "crypto";
import { env, requireConfigured } from "../config/env";

const PAYSTACK_BASE_URL = "https://api.paystack.co";

function authHeader() {
  const key = requireConfigured(env.PAYSTACK_SECRET_KEY, "PAYSTACK_SECRET_KEY");
  return { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
}

/**
 * Starts a wallet top-up. Returns a Paystack-hosted checkout URL — redirect
 * the user there, Paystack redirects back to CLIENT_URL once payment
 * completes, and the webhook (below) is what actually credits the wallet.
 * Never trust the redirect alone — always confirm via webhook or verifyTransaction.
 */
export async function initializeTransaction(params: {
  email: string;
  amountKobo: number;
  reference: string;
}) {
  const response = await fetch(`${PAYSTACK_BASE_URL}/transaction/initialize`, {
    method: "POST",
    headers: authHeader(),
    body: JSON.stringify({
      email: params.email,
      amount: params.amountKobo, // Paystack expects kobo already, so no conversion needed
      reference: params.reference,
      callback_url: `${env.CLIENT_URL}/you/wallet`,
    }),
  });

  if (!response.ok) {
    throw new Error(`Paystack initialize failed: ${response.status} ${await response.text()}`);
  }

  const json = (await response.json()) as {
    data: { authorization_url: string; access_code: string; reference: string };
  };
  return json.data;
}

/** Confirms a transaction actually succeeded — call this from the webhook handler, never trust the client alone. */
export async function verifyTransaction(reference: string) {
  const response = await fetch(`${PAYSTACK_BASE_URL}/transaction/verify/${reference}`, {
    headers: authHeader(),
  });

  if (!response.ok) {
    throw new Error(`Paystack verify failed: ${response.status} ${await response.text()}`);
  }

  const json = (await response.json()) as {
    data: { status: string; amount: number; reference: string };
  };
  return json.data;
}

/**
 * Confirms a webhook request genuinely came from Paystack, not an attacker
 * pretending to be one. Paystack signs the raw request body with your
 * secret key — this must run against the RAW body, before Express parses
 * it to JSON, or the signature won't match.
 */
export function verifyWebhookSignature(rawBody: Buffer, signatureHeader: string | undefined) {
  if (!signatureHeader) return false;

  const secret = requireConfigured(env.PAYSTACK_SECRET_KEY, "PAYSTACK_SECRET_KEY");
  const expected = crypto.createHmac("sha512", secret).update(rawBody).digest("hex");

  return expected === signatureHeader;
}
