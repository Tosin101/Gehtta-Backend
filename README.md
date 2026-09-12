# Gehtta Backend

Express + TypeScript + Prisma. Everything runs on Railway except the
services that inherently need to be external: Daily.co (calls), Paystack
(payments), Smile ID (ID verification), Resend (email/OTP/notifications),
and Cloudflare R2 (file storage — Railway has no built-in object storage).

## What's built

Every module the frontend needs, built in the same order as the screens:

| Module | Covers |
|---|---|
| **Auth** | Signup, email OTP verify, login, forgot/reset password, refresh, logout |
| **Users/Profile** | Profile fields, compatibility quiz submission, ID verification (Smile ID), photo + voice intro upload (R2 presigned URLs) |
| **Events** | Create/host (one-per-month + even-seat rule enforced), browse (with Match-Make eligibility filtering), join (waiting room vs. live rating session based on timing), submit ratings, automatic mutual-match detection |
| **Matches** | List matches, propose/accept a call time, Daily.co room creation, reveal, the post-call Match/Pop decision |
| **Dates** | Restaurant/reservation proposal, per-person wallet-based confirmation (5-day window), cancellation with refunds |
| **Wallet** | Balance + transaction history, Paystack top-up + webhook, internal debit/refund used by the Dates flow |
| **Circle** | Posts, comments, reactions (6 types), hide/report/block moderation |
| **Notifications** | In-app + email (no push, no SMS — matches your instruction) |
| **Jobs** | 3 Railway cron scripts: resolve stale Match/Pop decisions, expire unconfirmed reservations, send call reminders |

## Local setup

1. **Install dependencies**
   ```
   npm install
   ```

2. **Copy the env template and fill in the required ones**
   ```
   cp .env.example .env
   ```
   `DATABASE_URL`, `JWT_ACCESS_SECRET`/`JWT_REFRESH_SECRET`, and
   `RESEND_API_KEY` are required to boot at all. Everything else
   (R2, Smile ID, Paystack, Daily.co) is a `"PLACEHOLDER"` by design —
   the app starts fine without them, and each feature that needs one
   throws a clear, specific error the moment it's actually called
   without a real key, instead of a confusing SDK crash. Swap in your
   real keys as you get them.

3. **Generate the Prisma client and create the database tables**
   ```
   npx prisma generate
   npx prisma migrate dev --name init
   ```
   Run this on your own machine, not inside a restricted sandbox —
   Prisma needs to download its query engine binary the first time,
   which needs normal internet access.

4. **Run the full typecheck** — this is the real verification step:
   ```
   npm run typecheck
   ```
   This should pass clean once step 3 has generated the real Prisma
   client. If it doesn't, that's genuinely useful signal — paste me
   whatever it reports.

5. **Run it**
   ```
   npm run dev
   ```
   Visit `http://localhost:4000/health`.

## Deploying to Railway

1. Push this repo to GitHub (`Gehtta-Backend`).
2. Railway → **New Project → Deploy from GitHub repo** → select it.
3. **Add a Postgres service** to the same project — Railway auto-injects `DATABASE_URL`.
4. Add the rest of the env vars under your app service's **Variables** tab — real values once you have them, `PLACEHOLDER` is fine for anything you're not testing yet.
5. `railway.json` handles build/migrate/start automatically.
6. **Set up the 3 cron jobs** — Railway → your project → New → Cron Job, one each for:
   - `npm run job:resolve-stale-decisions` — every 30–60 min
   - `npm run job:expire-reservations` — every hour
   - `npm run job:send-call-reminders` — every 15–30 min

## Structure

```
src/
├── config/env.ts             # validates all env vars at startup; PLACEHOLDER-aware
├── db/client.ts                # shared Prisma client
├── lib/
│   ├── jwt.ts, otp.ts, resend.ts, asyncHandler.ts
│   ├── r2.ts                    # Cloudflare R2 presigned uploads
│   ├── paystack.ts               # top-up initialization, verification, webhook signature check
│   ├── daily.ts                   # call room + meeting token creation
│   └── smileId.ts                  # Enhanced KYC (ID + name/DOB match)
├── middleware/
│   ├── errorHandler.ts, requireAuth.ts, rateLimit.ts
├── modules/
│   ├── auth/       users/       events/
│   ├── matches/ (calls + date reservations)
│   ├── wallet/     circle/     notifications/
├── jobs/            # Railway cron scripts
├── types/express.d.ts   # req.userId, req.rawBody
├── app.ts
└── server.ts
```

## Honest gaps — not done yet, worth knowing about

- **Prisma client was never fully generated in the environment this was
  built in** (sandboxed, no access to Prisma's binary download servers).
  The code was written carefully against the real package APIs (verified
  Smile ID's actual SDK shape directly from its installed `.d.ts` files,
  not from memory), but step 4 above is the real confirmation — treat a
  clean `npm run typecheck` as the actual "this compiles" signal, not
  this README.
- **Smile ID's Enhanced KYC result-code check** (`resultCode?.startsWith("1")`
  in `users.service.ts`) is my best understanding of their result-code
  convention, not something tested against a live sandbox response —
  worth confirming against Smile ID's dashboard the first time a real
  verification runs.
- **Match/Pop mutual-rating threshold** (7/10, in `events.service.ts`) is a
  clearly-marked placeholder, worth revisiting with real event data.
  **The quiz scoring is no longer a placeholder** — `quiz.ts` is now built
  directly against the real `quiz-questions.ts` content (all 10 questions,
  weighted across 7 dimensions: curiosity, warmth, ambition, groundedness,
  adventurousness, presence, pace), and was actually run and verified
  end-to-end in this build (not just typechecked) — three different answer
  patterns produced correctly differentiated headlines and tags. One honest
  caveat: **Pace has the thinnest signal** of the 7 dimensions, since only
  5 of the 40 answer options touch it at all (the question set wasn't
  originally designed with a "pace" dimension in mind). It still works
  correctly — maxes out at 100 like any other dimension — it just takes a
  more consistent answer pattern to get there. If Pace matters a lot for
  future matching features, a dedicated question would strengthen it.
- **No automated tests.** Given the scope, this is a real gap worth closing
  before this handles real signups, especially around the wallet debit/refund
  and Match/Pop resolution logic, where a bug costs someone real money or a
  stuck match.
- **CORS is wide open to a single `CLIENT_URL`** — fine for one frontend origin.
