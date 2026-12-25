import bcrypt from "bcryptjs";
import { db } from "../../db/client";
import { AppError } from "../../middleware/errorHandler";
import { sendOtpEmail } from "../../lib/resend";
import {
  compareOtp,
  generateOtp,
  hashOtp,
  isOtpExpired,
  MAX_OTP_ATTEMPTS,
  otpExpiryDate,
} from "../../lib/otp";
import { hashRefreshToken, signAccessToken, signRefreshToken, verifyRefreshToken } from "../../lib/jwt";

const PASSWORD_SALT_ROUNDS = 12;

async function issueTokenPair(userId: string) {
  const accessToken = signAccessToken({ userId });
  const refreshToken = signRefreshToken({ userId });
  const refreshTokenHash = hashRefreshToken(refreshToken);

  await db.user.update({
    where: { id: userId },
    data: { refreshTokenHash },
  });

  return { accessToken, refreshToken };
}

export async function signup(email: string, password: string) {
  const existing = await db.user.findUnique({ where: { email } });

  if (existing?.isVerified) {
    throw new AppError("An account with this email already exists.", 409);
  }

  const passwordHash = await bcrypt.hash(password, PASSWORD_SALT_ROUNDS);
  const otp = generateOtp();
  const otpCodeHash = await hashOtp(otp);

  if (existing) {
    // Unverified signup left mid-flow — restart it rather than blocking the person.
    await db.user.update({
      where: { email },
      data: {
        passwordHash,
        otpCodeHash,
        otpPurpose: "SIGNUP_VERIFY",
        otpExpiresAt: otpExpiryDate(),
        otpAttempts: 0,
      },
    });
  } else {
    await db.user.create({
      data: {
        email,
        passwordHash,
        otpCodeHash,
        otpPurpose: "SIGNUP_VERIFY",
        otpExpiresAt: otpExpiryDate(),
      },
    });
  }

  await sendOtpEmail(email, otp, "verify");
  return { message: "Check your email for a verification code." };
}

export async function verifySignupOtp(email: string, otp: string) {
  const user = await db.user.findUnique({ where: { email } });

  if (!user || user.otpPurpose !== "SIGNUP_VERIFY") {
    throw new AppError("Invalid verification request.", 400);
  }

  if (user.isVerified) {
    throw new AppError("This account is already verified.", 400);
  }

  if (isOtpExpired(user.otpExpiresAt)) {
    throw new AppError("This code has expired. Request a new one.", 400);
  }

  if (user.otpAttempts >= MAX_OTP_ATTEMPTS) {
    throw new AppError("Too many attempts. Request a new code.", 429);
  }

  const isMatch = await compareOtp(otp, user.otpCodeHash ?? "");

  if (!isMatch) {
    await db.user.update({
      where: { id: user.id },
      data: { otpAttempts: { increment: 1 } },
    });
    throw new AppError("That code doesn't match.", 400);
  }

  await db.user.update({
    where: { id: user.id },
    data: {
      isVerified: true,
      otpCodeHash: null,
      otpPurpose: null,
      otpExpiresAt: null,
      otpAttempts: 0,
    },
  });

  const tokens = await issueTokenPair(user.id);
  return { ...tokens, userId: user.id };
}

export async function resendOtp(email: string, purpose: "verify" | "reset") {
  const user = await db.user.findUnique({ where: { email } });

  // Deliberately vague response either way — confirming or denying that an
  // email exists is itself information a bad actor could use.
  const genericResponse = { message: "If that account exists, a code has been sent." };

  if (!user) return genericResponse;
  if (purpose === "verify" && user.isVerified) return genericResponse;

  const otp = generateOtp();
  const otpCodeHash = await hashOtp(otp);

  await db.user.update({
    where: { id: user.id },
    data: {
      otpCodeHash,
      otpPurpose: purpose === "verify" ? "SIGNUP_VERIFY" : "PASSWORD_RESET",
      otpExpiresAt: otpExpiryDate(),
      otpAttempts: 0,
    },
  });

  await sendOtpEmail(email, otp, purpose);
  return genericResponse;
}

export async function login(email: string, password: string) {
  const user = await db.user.findUnique({ where: { email } });

  // Same error either way — don't reveal whether the email is registered.
  const invalidCredentials = () => new AppError("Incorrect email or password.", 401);

  if (!user) throw invalidCredentials();
  if (!user.isVerified) throw new AppError("Please verify your email first.", 403);

  const isMatch = await bcrypt.compare(password, user.passwordHash);
  if (!isMatch) throw invalidCredentials();

  const tokens = await issueTokenPair(user.id);
  return { ...tokens, userId: user.id };
}

export async function forgotPassword(email: string) {
  return resendOtp(email, "reset");
}

export async function resetPassword(email: string, otp: string, newPassword: string) {
  const user = await db.user.findUnique({ where: { email } });

  if (!user || user.otpPurpose !== "PASSWORD_RESET") {
    throw new AppError("Invalid or expired reset request.", 400);
  }

  if (isOtpExpired(user.otpExpiresAt)) {
    throw new AppError("This code has expired. Request a new one.", 400);
  }

  if (user.otpAttempts >= MAX_OTP_ATTEMPTS) {
    throw new AppError("Too many attempts. Request a new code.", 429);
  }

  const isMatch = await compareOtp(otp, user.otpCodeHash ?? "");
  if (!isMatch) {
    await db.user.update({
      where: { id: user.id },
      data: { otpAttempts: { increment: 1 } },
    });
    throw new AppError("That code doesn't match.", 400);
  }

  const passwordHash = await bcrypt.hash(newPassword, PASSWORD_SALT_ROUNDS);

  await db.user.update({
    where: { id: user.id },
    data: {
      passwordHash,
      otpCodeHash: null,
      otpPurpose: null,
      otpExpiresAt: null,
      otpAttempts: 0,
      // Force re-login everywhere after a password reset — a stale session
      // shouldn't survive a password change.
      refreshTokenHash: null,
    },
  });

  return { message: "Password updated. Please sign in again." };
}

export async function refreshSession(refreshToken: string) {
  let payload;
  try {
    payload = verifyRefreshToken(refreshToken);
  } catch {
    throw new AppError("Session expired. Please sign in again.", 401);
  }

  // Swap the old token for a new one in a single step. If this isn't the
  // user's current token (already replaced, signed out, or password changed),
  // nothing matches and the session is refused.
  const refreshed = signRefreshToken({ userId: payload.userId });
  const swapped = await db.user.updateMany({
    where: { id: payload.userId, refreshTokenHash: hashRefreshToken(refreshToken) },
    data: { refreshTokenHash: hashRefreshToken(refreshed) },
  });
  if (swapped.count === 0) {
    throw new AppError("Session expired. Please sign in again.", 401);
  }

  return { accessToken: signAccessToken({ userId: payload.userId }), refreshToken: refreshed };
}

export async function logout(userId: string) {
  await db.user.update({
    where: { id: userId },
    data: { refreshTokenHash: null },
  });
  return { message: "Signed out." };
}
