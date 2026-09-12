import { Resend } from "resend";
import { env } from "../config/env";

const resend = new Resend(env.RESEND_API_KEY);

/**
 * Sends the 6-digit OTP email — used for both signup verification and
 * password reset (the frontend's OtpInput + ResendCountdown components
 * expect the same 6-digit format for both flows).
 */
export async function sendOtpEmail(to: string, code: string, purpose: "verify" | "reset") {
  const subject =
    purpose === "verify" ? "Verify your Gehtta account" : "Reset your Gehtta password";

  const heading =
    purpose === "verify" ? "Confirm it's you" : "Reset your password";

  await resend.emails.send({
    from: env.EMAIL_FROM,
    to,
    subject,
    html: `
      <div style="font-family: sans-serif; max-width: 420px; margin: 0 auto;">
        <h2>${heading}</h2>
        <p>Your Gehtta verification code is:</p>
        <p style="font-size: 32px; font-weight: 700; letter-spacing: 8px;">${code}</p>
        <p style="color: #6B6878;">This code expires in 10 minutes. If you didn't request this, you can ignore this email.</p>
      </div>
    `,
  });
}

/**
 * Generic notification email — used for anything time-sensitive enough to
 * need an email as well as the in-app notification (reveal deadlines,
 * match confirmations, reservation reminders).
 */
export async function sendNotificationEmail(to: string, title: string, body: string) {
  await resend.emails.send({
    from: env.EMAIL_FROM,
    to,
    subject: title,
    html: `
      <div style="font-family: sans-serif; max-width: 420px; margin: 0 auto;">
        <h2>${title}</h2>
        <p>${body}</p>
        <p style="color: #6B6878; font-size: 13px;">Open Gehtta to see the details.</p>
      </div>
    `,
  });
}
