# 02: Architecture

> Draft, 2026-12-17. Items marked ❓ are open; see [08-open-questions.md](08-open-questions.md).

## Diagram

```
Browser: React 18 + Vite + Tailwind (existing app)
  │   1. Enter @ucalgary.ca email → server emails a 6-digit code → enter code → get a session token
  │   2. Calls our API with  Authorization: Bearer <session token>
  ▼
Azure App Service: Node.js + Express server
  ├─ checks the session token on EVERY request (exists, not expired, not revoked, user not disabled)
  ├─ sends login codes via Azure Communication Services Email
  ├─ checks quotas, upload limits, monthly spend cap
  ├─ Azure Database for PostgreSQL: users, semesters, courses, parse cache, usage log
  └─ cache miss → Anthropic API (Claude Haiku 5.5)
        PDF as a document block + cached system prompt → JSON, validated by our server
```

## Components

### Frontend (existing `courseiq/`)
- Keep React 18, Vite 5, Tailwind 3.
- **Keep in the browser:** `calendarUtils.js` (date math), `gradeCalculator.js`, `holidays.js`. They're pure functions and need no server.
- **Remove:** `ApiKeySetup.jsx`, the Gemini call, `localStorage` as the source of truth for courses.
- **Add:** an email-code login screen, an API client, an admin semester page, a "backend offline" banner, and the weight-sum warning on `ConfirmationScreen`.
- **Hosting:** **Azure Static Web Apps, Free plan** (decided 2026-12-17; Netlify dropped). Free, supports custom domains with free HTTPS, and keeps everything in one Azure account. `netlify.toml` is the v3 leftover; move it to `archive/` when v4 ships.
- **Data format:** Claude returns the **test-runner (GT) schema** (decided, Q5): `sections` object, `instructors[]`, `teaching_assistants[]`, `grading_components[]` with `children[]`, `pass_conditions[]`, `week_number` date source. The React components (`CourseUpload`, `ConfirmationScreen`, `FocusedCourseView`, `Calendar`, `GradeCalculator`, `SectionPicker`) and `calendarUtils.js`/`gradeCalculator.js` must be **rewritten for that schema**. Upside: one schema everywhere, and the test runner compares Claude's output to `ground_truth.mjs` directly, with no adapter.

### Backend (new, e.g. `server/` at the repo root)
- **Node.js (LTS) + Express, written in TypeScript** (owner's choice, 2026-12-17). Use the Anthropic SDK's own types; consider moving the shared date/grade utils to TypeScript too.
- **Official Anthropic SDK** (`@anthropic-ai/sdk`). Don't hand-roll HTTP calls.
- **Why Node:** same language as the frontend, so the date/grade logic and the output schema can be shared, and the existing test runner (`courseiq/test/runner.mjs`) is already Node.
- Responsibilities: auth verification, the parse pipeline ([04-api-spec.md](04-api-spec.md)), course CRUD, semesters, quotas, logging.

### Database
- **PostgreSQL**, specifically **Azure Database for PostgreSQL – Flexible Server**. ✅ Confirmed in the free services: **750 h/month of Burstable B1MS, 32 GB storage, 32 GB backup, for 12 months** (enough for one server 24/7).
- **To stay free:** SKU **B1MS** only, storage **≤ 32 GB**, **high availability off**, **geo-redundant backup off**, only **one** server.
- **Why Postgres over MySQL:** both are full production databases. Postgres's **JSONB** column type stores Claude's whole JSON reply and lets you query and index any field inside it. MySQL has a JSON type too, but it can only index fields you choose ahead of time. This data is JSON-heavy, so Postgres fits better.
- **Why not SQLite:** it's a single file inside the app, and cloud hosts can wipe local disks.

### AI: Claude
- **Model:** `claude-haiku-5-5` (≈ $0.10 / $0.50 per million input/output tokens for prompts up to 100K tokens). If it fails the ground-truth tests, try `claude-sonnet-5-5` ($2 / $10).
- **PDF input:** send the PDF as a base64 `document` block (limits: 32 MB request, 600 pages, both far above our upload limits).
- **Output format:** plain JSON, **validated on our server** against the full schema (types, allowed values, required fields), with one retry before returning `AI_INVALID_OUTPUT`. Strict structured outputs (`output_config.format`) were tried in spike B and rejected: our schema is too large (D41).
- **Prompt caching:** the long parsing prompt is identical every time, so put it in `system` with `cache_control`. Repeat calls then pay about 10% for that part. Verify with `usage.cache_read_input_tokens > 0`.
- **API changes vs Gemini to remember:**
  - **No `temperature` parameter.** The current API rejects `temperature`/`top_p`/`top_k`. Consistency comes from a clear prompt + server-side validation.
  - **Thinking is adaptive and on by default on Haiku 5.5**, and `effort` defaults to `medium`. We use **`high`** (D45): much more accurate than `medium`, ~$0.008 per parse. A parse takes ~20-60 s, so the upload screen needs a progress state.
  - Always check `stop_reason`: handle `refusal` and `max_tokens` (truncated output) as errors.
  - Use streaming plus the SDK's final-message helper if outputs are long, to avoid HTTP timeouts.
- **Prompt:** port v3's `PARSE_PROMPT` (in `courseiq/src/utils/gemini.js`) and **remove copied answers from the test outlines** (ENSF 338 lab dates, ENSF 380 instructor names, MATH 271 quiz weeks). That's overfitting.

### Authentication: emailed one-time code (passwordless)
> **Changed 2026-12-17 (D38).** Sign in with Microsoft was dropped: the UofC directory blocks students from registering apps *and* from opening Entra ID at all (so no own tenant either), and it would almost certainly require admin consent for outside apps. Same model as Prep101: no passwords, just a code sent to your inbox.

**Flow**
1. User enters their email. Server accepts only addresses whose domain is exactly `ucalgary.ca` (lowercase + trim first; reject `x@ucalgary.ca.evil.com`, etc.).
2. Server generates a **6-digit code** with a cryptographic RNG (`crypto.randomInt`), stores only its **hash** (HMAC-SHA256 with a server secret `CODE_PEPPER`) with a **10-minute expiry**, invalidates older codes for that email, and emails the code.
3. The response is the same whether or not the email is new ("If that's a UofC address, a code is on its way"), so it doesn't reveal who has an account.
4. User enters the code. Server compares hashes in **constant time**; **max 5 wrong attempts** per code, then that code is dead. Codes are single-use.
5. On success: create the user on first login, then issue a **session token**: 32 random bytes, returned once to the browser; only its SHA-256 hash is stored in `sessions`. **Sliding expiry (owner request, D39):** the session expires only after **90 days without use**; every request pushes `expires_at` forward (write at most once a day to avoid a DB write per request). Regular users effectively stay logged in forever. Logout deletes it; **"Log out of all devices"** deletes all of the user's sessions.
6. Every API request sends `Authorization: Bearer <session token>`; the server hashes it and looks it up on **every** request.

**Why an opaque session token, not a JWT:** it can be revoked instantly (logout, disabled user) because the server checks the database each time. A JWT is valid until it expires. At this scale the extra DB lookup costs nothing.

**Why a bearer header, not a cookie:** the frontend (`courseiq.ca`) and API (`*.azurewebsites.net`) are different sites, and browsers increasingly block cross-site cookies. The token lives in `localStorage`; the tradeoff is that an XSS bug could read it, so no `dangerouslySetInnerHTML` and keep the CSP tight.

**Rate limits (stop email-bombing and guessing)**
- Per email: 1 code per 60 s, 5 per hour.
- Per IP: 20 code requests per hour, 30 verify attempts per hour.
- Brute force math: 5 guesses on a 1-in-1,000,000 code = 0.0005% chance per code.

**Email sending: Azure Communication Services (ACS) Email**
- Create a Communication Services resource + an Email Communication Service; start with the free **Azure-managed domain** (`DoNotReply@<random>.azurecomm.net`).
- Cost: roughly US$0.00025 per email, effectively $0 (paid from credit).
- Risk: UofC's spam filter may junk it. Fix: verify **`courseiq.ca`** as a custom sending domain (TXT + SPF + DKIM records added in Wix DNS) and send from `login@courseiq.ca`.
- Check in the spike: Azure-managed domains have low sending limits and new/student subscriptions may have extra limits; fine for a demo but confirm.
- **Retirement notice:** Microsoft announced (2026-09-23) that **ACS Email is retired effective 2028-09-30** (maintenance mode; new onboarding still allowed "subject to change"; replacements: Microsoft 365 HVE / Exchange Online / Marketplace partners). Our horizon is ~Dec 2027, so this is acceptable, but keep email sending behind one small `sendLoginCode(email, code)` function so the provider can be swapped (e.g. Resend/SendGrid) without touching the auth logic. Source: aka.ms/acs-retirement.
- **Set up 2026-12-17:** resource group `courseiq-rg` (Canada Central); Email Communication Service `courseiq-email` (data location Canada) with a verified Azure-managed domain `…azurecomm.net`; Communication Service `courseiq-comm` connected to it.
- Secrets (`ACS_CONNECTION_STRING`, `CODE_PEPPER`) live in App Service settings only.

**Admin:** `ADMIN_EMAILS` env var (the owner's `@ucalgary.ca` address). Role is never set by the frontend.

### Hosting the backend: Azure App Service
- Azure App Service (Linux, Node), **Free F1** tier: always free ("up to 10 apps, 1 GB storage, 1 hour per day"; the hour is believed to be CPU time, not uptime). It sleeps when idle, so the first visit after a while is slow. If F1 is too limited, try **Azure Container Apps** (also free: 180,000 vCPU-seconds/month) before paying for Basic B1 (~$13/month).
- **Runs non-stop** until about Dec 2027 (decided 2026-12-17). Costs ~$0 within the free amounts.
- Optional: store the Claude key in **Key Vault** (10,000 free operations/month) instead of plain app settings. It's a good practice to show, but not required.
- Secrets (Claude key, DB connection string) live in **App Service application settings**, never in the repo or the browser.

### Domain: `courseiq.ca` (bought at **Wix**, 2026-12-17, domain only, ~CA$15/year)
- No Wix site plan or business email is needed. Check auto-renew in Wix → Domains.
- **Connect to Azure Static Web Apps (Phase 6):** Static Web App → Custom domains → Add. Azure shows the records to create; add them in **Wix → Domains → Manage DNS records**. `www.courseiq.ca` is a simple CNAME. The bare `courseiq.ca` (apex) needs an ALIAS/ANAME-style record that Wix may not support. **Verify at Phase 6**; fallbacks: make `www.courseiq.ca` the main address and forward the bare domain to it, or move DNS to Azure DNS (~US$0.50/month, paid from credit). HTTPS is issued automatically.
- **Then update:** the API's CORS allow-list to include `https://courseiq.ca`.
- API stays on `*.azurewebsites.net` (F1 doesn't allow custom domains).

### Infrastructure as Code: deploy / teardown (now optional)
> **Update 2026-12-17:** since everything fits the free tier, the app **runs non-stop** and teardown is no longer needed to save money. Bicep is still useful as a disaster-recovery button (rebuild everything with one command), but it moves to a "nice to have" phase. If teardown is ever used, it must **`pg_dump` the database to the owner's laptop first** and deploy must restore it (owner wants their data kept).

- Describe every Azure resource in **Bicep** (`infra/main.bicep`).
- `deploy` script: create the resource group → deploy Bicep → set app settings → deploy server code → run DB migrations → seed (semesters + optionally the owner's demo courses).
- `teardown` script: `az group delete` on the resource group, which removes everything so costs drop to about $0.
- **Why:** on Azure you pay while resources **exist**, not while they're used. A stopped App Service plan can still bill, and a stopped Postgres Flexible Server reportedly restarts itself after about 7 days. Deleting is the only reliable off switch.
- Scripts must work on **Windows** (PowerShell or npm scripts calling the Azure CLI).

## v3 → v4 file fate

| File | Fate |
|---|---|
| `courseiq/src/utils/gemini.js` | `PARSE_PROMPT` moves to the server (rewritten for Claude). Helpers like `validateSemesterLabel`/`semesterMatches` move to the server or to shared code. |
| `courseiq/src/components/ApiKeySetup.jsx` | Removed |
| `courseiq/src/components/CourseUpload.jsx` | Calls `POST /api/parse` instead of Gemini; maps new error codes |
| `courseiq/src/components/ConfirmationScreen.jsx` | Add the weight-sum ≠ 100% warning |
| `courseiq/src/components/SemesterSelector.jsx` | Students pick from admin-set semesters; admin gets an edit page |
| `courseiq/src/components/GradeCalculator.jsx` | Load/save scores via the API |
| `courseiq/src/App.jsx` | `localStorage` → API; login gate instead of the API-key gate |
| `courseiq/src/utils/calendarUtils.js`, `gradeCalculator.js`, `holidays.js` | Unchanged (stay in the browser) |
| `courseiq/src/utils/groq.js`, `pdfExtract.js` | Already retired; keep as archive or delete |
| `courseiq/test/runner.mjs` | Ported to call the Claude parse pipeline (Phase 5) |
| `app/` (Python FastAPI, v1) | Dead code from Feb 2026; keep as history or delete |
