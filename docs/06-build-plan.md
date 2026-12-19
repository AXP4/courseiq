# 06: Build Plan

> Draft, 2026-12-17. Build in order; each phase ends with a "done when" check. Protect money before features.

## Phase 0: Planning ✅ (in progress)
- [x] Decisions recorded ([07-decision-log.md](07-decision-log.md))
- [x] Azure for Students activated; $5 budget + 80% alert created
- [ ] Owner reviews docs and answers [08-open-questions.md](08-open-questions.md)

**Done when:** no open question blocks Phase 1.

## Phase 1: Spikes (try the risky things first, throwaway code is fine)
**A. Login. ✅ Done 2026-12-17: test email reached the UofC inbox (Gmail: junk).** ~~Microsoft login~~: tried 2026-12-17, blocked (UofC denies app registration and Entra ID access) → switched to emailed codes (D38). New spike:
1. Create an **Azure Communication Services** resource + **Email Communication Service** with the free Azure-managed domain; connect them.
2. Node script: send a test code email to the owner's `@ucalgary.ca` address.
3. Outcome: inbox / junk / not delivered. If junk or blocked → verify `courseiq.ca` as a sending domain (DNS records in Wix) and retry.
4. Note any sending limits on the student subscription.

**B. Claude Haiku on one real outline. ✅ Done 2026-12-18: ~US$0.006 per parse; strict schema not possible (D41). Results in [08-open-questions.md](08-open-questions.md).**
1. Get an Anthropic API key (Claude Console). Set a Console spend limit.
2. Node script: send one PDF (e.g. ENSF 338) with the ported prompt + a JSON schema via structured outputs; print the result and `usage`.
3. Measure the real cost per parse and check `cache_read_input_tokens` on a second call.

**Done when:** a code email reaches the UofC inbox (not junk), and one outline parses on Haiku with a measured cost.

## Phase 2: Server skeleton + login, running locally
> **Built 2026-12-19** on branch `feat/v4-server`; 17 server tests pass and the flow was driven in a real browser with the code shown in the terminal. **Done 2026-12-19:** the owner logged in with a code emailed to a real UofC inbox.
>
> **Don't merge this branch to `main` before the server is hosted (Phase 6):** the live v3 site builds from `main`, and the new login screen needs a server.

- `server/` with Express, `/api/health`, `/api/auth/request-code`, `/api/auth/verify-code`, `/api/auth/logout`, session middleware.
- Local Postgres (the PC's PostgreSQL 18 programs, own data folder `server/.pgdata`, port 5433; no Docker) + migrations for all tables in [03-data-model.md](03-data-model.md).
- Rate limits on the auth routes; codes hashed; sessions hashed.
- Frontend: email → code login screen replaces `ApiKeySetup`; API client sends the session token.

**Done when:** locally, entering your UofC email → code from your inbox → logged in, `/api/me` shows your email; a request without a token gets 401; a 6th wrong code is rejected; a used code can't be reused.

## Phase 3: Protection + parse pipeline (before anything else uses Claude)
> **Done 2026-12-19.** 29 server tests pass (all the abuse cases below, plus parallel uploads). Two real uploads in a browser: 53 s together, about $0.019; uploading them again took 0.2 s and was free. The 153 saved answers score the same through the server code. `courseiq/src/utils/parseOutline.js` converts the server format to the v3 screens and goes away in Phase 4.

- `POST /api/parse` with the full pipeline from [04-api-spec.md](04-api-spec.md): file checks, hash cache, quotas, spend cap, Claude call, validation, logging.
- Frontend `CourseUpload` calls it; maps error codes; countdown for retryable errors.

**Done when:** you've tried to abuse it (non-PDF, 31-page PDF, 11th upload in a day, cap set to $0.01) and every attempt is rejected with the right code; the same file uploaded twice is a cache hit.

## Phase 4: Courses, semesters, scores
> **Done 2026-12-19.** Checked in real browsers: a second browser showed the same courses, calendar and marks. 37 server tests and 19 website tests pass. On the 17 saved answers, the new calendar keeps every real date the old one found and adds 23 that used to be "no date". There is no import of courses saved by v3 in the browser (the new site has a different address, so it can't see them).

- **Rewrite the React screens and `calendarUtils.js`/`gradeCalculator.js` for the GT schema** (decision Q5). This is the biggest frontend task; do it alongside the TypeScript conversion if moving the frontend to TS too.
- Course CRUD; `App.jsx` reads/writes courses via the API instead of `localStorage`.
- Admin semester page; students pick from the list; `calendarUtils` uses those dates.
- Grade calculator scores saved via `PATCH /api/courses/:id`.
- **Overall-grade mode:** per-component toggle "Individual items ↔ Overall %" in `GradeCalculator.jsx`. In `gradeCalculator.js`, add one helper (e.g. `getComponentGrade(comp, entry)`) that returns `entry.overall` in overall mode and otherwise the existing `getComponentResult`/`getPointsCapResult`, and use it in both `calculateCurrentGrade` and `calculateNeeded`. This doesn't need the backend, so it can be built and tested early.
- Weight-sum warning on the review screen; "backend offline" banner.

**Done when:** log in on a second browser and see the same courses, calendar and saved scores.

## Phase 5: Accuracy (port the test runner)
- Port `courseiq/test/runner.mjs` to call the server's parse function with Claude (not Groq).
- Claude outputs the GT schema (decided), so the runner compares directly against `ground_truth.mjs` with no adapter.
- **Remove copied test answers from the prompt** (overfitting) and set aside **2–3 new outlines as a hold-out set** that are never used while editing the prompt.
- Run all 12 on Haiku; if it falls short, try Sonnet on the failures. Pick the cheapest model that passes.
- Rule: **re-run all 12 after every prompt change**, not just the one being fixed.

**Done when:** the agreed accuracy bar is met on the 12 and the hold-out score is recorded honestly (❓ Q7 sets the bar).

## Phase 6: Deploy to Azure (runs non-stop)
> **Hosted 2026-12-19.** Still to check: a real login and upload on the live site, and the Azure cost after a few days.
>
> | Part | Where |
> |---|---|
> | Website | GitHub Pages, branch `gh-pages` of `AXP4/courseiq`, at https://courseiq.ca (D58) |
> | Server | App Service `courseiq-api` (plan `courseiq-plan-westus`, F1), https://courseiq-api.azurewebsites.net |
> | Database | Postgres 18 `courseiq-pg` (B1MS, 32 GB, no autogrow, HA or geo-backup); firewall allows only the server's outbound addresses |
>
> All in resource group `courseiq-rg`, region West US. Live settings: `server/.env.production` (gitignored) and the App Service settings; change both.
>
> **Update the server:** zip `src`, `migrations`, `package.json`, `package-lock.json` and a clean `node_modules` (`npm ci --omit=dev`), then `az webapp deploy -g courseiq-rg -n courseiq-api --src-path api.zip --type zip`. Migrations run on start.
> **Update the website:** build with `VITE_API_URL=https://courseiq-api.azurewebsites.net`, add `CNAME` (`courseiq.ca`) and `.nojekyll`, push the result to `gh-pages`.
> If the App Service plan changes, its outbound addresses can change: update the database firewall.

- Create App Service **F1** + Postgres Flexible Server **B1MS (≤ 32 GB, no HA, no geo-backup)** + app settings. Do it by hand in the portal first if that's faster, then capture it in Bicep (Phase 7).
- Run migrations; the admin enters semesters in the app.
- Deploy the frontend to **Azure Static Web Apps (Free)** (GitHub Actions workflow it generates), pointed at the App Service API URL; attach `courseiq.ca`.
- Check Cost Management after a few days: it should show ~$0.

**Done when:** the live site works end to end, and after a week Cost Management still shows ~$0.

## Phase 7: Nice to have
- **Bicep** (`infra/main.bicep`) + `deploy` script that rebuilds everything with one command (disaster recovery). Any teardown script must `pg_dump` to the laptop first.
- `docker compose up` runs the whole stack locally.
- 2-minute demo video linked in the README.

## Ongoing rules
- Update `CLAUDE.md` and these docs after meaningful changes.
- Commit only when the owner asks.
