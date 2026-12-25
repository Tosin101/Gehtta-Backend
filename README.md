# Gehtta Backend

Express + TypeScript + Prisma. Everything runs on Railway except the
services that inherently need to be external: Daily.co (calls), Paystack
(payments), MetaMap (ID verification), Resend (email/OTP/notifications),
and Cloudflare R2 (file storage — Railway has no built-in object storage).

## What's built

Every module the frontend needs, built in the same order as the screens:

| Module | Covers |
|---|---|
| **Auth** | Signup, email OTP verify, login, forgot/reset password, refresh, logout |
| **Users/Profile** | Profile fields, compatibility quiz submission, ID verification (MetaMap), photo + voice intro upload (R2 presigned URLs) |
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
   (R2, MetaMap, Paystack, Daily.co) is a `"PLACEHOLDER"` by design —
   the app starts fine without them, and each feature that needs one
   throws a clear, specific error the moment it's actually called
   without a real key, instead of a confusing SDK crash. Swap in your
   real keys as you get them.

3. **Generate the Prisma client and create the database tables**
   ```
   npx prisma generate
   npx prisma migrate deploy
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
│   ├── metamap.ts                  # ID verification config + webhook
│   ├── age.ts                      # 18+ rule
│   └── access.ts                   # who may host, join and rate (18+ and ID verified)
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

## Tests

Tests need their own empty Postgres database. Never point them at your real one.

1. Create a database called `gehtta_test`.
2. Create its tables, using that database's address:
   ```
   DATABASE_URL="postgresql://user:password@localhost:5432/gehtta_test" npx prisma migrate deploy
   ```
3. Run the tests:
   ```
   TEST_DATABASE_URL="postgresql://user:password@localhost:5432/gehtta_test" npm test
   ```

These commands are for Mac, Linux or Git Bash on Windows. Daily, Paystack and
email are faked in tests, so no calls, charges or emails are made.

## Rules the backend enforces

- **Refunds** return exactly what each person paid. Once anyone has paid, the
  restaurant and price are locked until someone cancels.
- **Photos** are only sent once both people in a match have revealed. Until
  then `profilePhotoUrl` is `null`. Circle posts never include photos.
- **Private choices** stay private. A call includes `iRevealed`,
  `bothRevealed` and `myDecision`, never the other person's answer on its own.
- **Hosting, joining and rating** need an adult (18+) with a verified ID. To
  test locally before MetaMap is set up, put `SKIP_ID_CHECK_FOR_TESTING="true"`
  in your `.env`. The app refuses to start with that on in production.

## Honest gaps — not done yet, worth knowing about

- **MetaMap's webhook format is unconfirmed.** The header name and status
  words in `src/lib/metamap.ts` are a best guess until a real webhook arrives.
  Nobody can join events until this works, so test it early. The date of birth
  is also typed in by the user and not yet compared with the one on their ID.
- **Restaurant prices come from the app user**, and both people are charged
  the same amount. The 70/30 split and real restaurants are still to be built.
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
- **Tests cover the critical rules only**: money, sessions, call rooms, photo
  privacy, and the 18+ and ID checks.
- **CORS is wide open to a single `CLIENT_URL`** — fine for one frontend origin.
