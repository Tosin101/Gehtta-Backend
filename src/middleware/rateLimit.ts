import rateLimit from "express-rate-limit";

// Limits brute-forcing on login/signup/OTP endpoints — the gap flagged in
// the first backend pass, closed now that the full module set is here.
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 20, // 20 requests per window per IP across all /api/auth/* routes
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many attempts. Please wait a few minutes and try again." },
});
