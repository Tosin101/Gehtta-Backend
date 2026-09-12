import cors from "cors";
import express from "express";
import { env } from "./config/env";
import { errorHandler } from "./middleware/errorHandler";
import { authLimiter } from "./middleware/rateLimit";
import { authRouter } from "./modules/auth/auth.routes";
import { usersRouter } from "./modules/users/users.routes";
import { walletRouter } from "./modules/wallet/wallet.routes";
import { eventsRouter } from "./modules/events/events.routes";
import { matchesRouter } from "./modules/matches/matches.routes";
import { circleRouter } from "./modules/circle/circle.routes";
import { notificationsRouter } from "./modules/notifications/notifications.routes";

export const app = express();

app.use(cors({ origin: env.CLIENT_URL, credentials: true }));

// Captures the raw request body alongside the parsed JSON — the Paystack
// webhook needs the exact raw bytes to verify its signature; parsed JSON
// alone isn't enough (re-serializing it wouldn't byte-match the original).
app.use(
  express.json({
    verify: (req, _res, buf) => {
      (req as any).rawBody = buf;
    },
  })
);

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

// Auth endpoints get rate-limited — this was flagged as missing in the
// first pass and is now closed before it ships with real users.
app.use("/api/auth", authLimiter, authRouter);

app.use("/api/users", usersRouter);
app.use("/api/wallet", walletRouter);
app.use("/api/events", eventsRouter);
app.use("/api/matches", matchesRouter);
app.use("/api/circle", circleRouter);
app.use("/api/notifications", notificationsRouter);

// Must be registered last — Express calls this for any error thrown
// (or passed to `next`) by a route above it.
app.use(errorHandler);
