# 07: Decision Log

The planning conversation from 2026-11-12 to 2026-12-17, condensed so it never has to be re-discussed. Format: **decision**, then why, then alternatives rejected.

## Goal & scope
| # | Decision | Why | Rejected |
|---|---|---|---|
| D1 | Go full stack: **one owner API key**, user accounts, admin-set semester dates | Remove "get your own API key" friction; set semester dates once instead of per student | Keep v3 client-side BYO-key |
| D2 | **A small project, not a public service at scale** | Keeps cost about $0 | Always-on public service |
| D3 | **No demo/guest login** | Every account is a real UofC inbox, so limits per person work | Guest account with seeded data |
| D4 | **Start fresh**: no import of v3 `localStorage` data | Few or no existing users; import code isn't worth it | Import on first login |
| D5 | Budget **$5/month max** | Owner's limit; the expected load is tiny | |

## AI
| # | Decision | Why | Rejected |
|---|---|---|---|
| D6 | **Claude instead of Gemini** | Owner's choice | Gemini (v3) |
| D7 | **Start with Claude Haiku 5.5** (`claude-haiku-5-5`); escalate to Sonnet 5.5 only if tests fail | ~1/20 the cost of Sonnet per parse; pick the cheapest model that passes the 12 ground truths | Starting with Opus/Sonnet |
| D8 | ~~Use **structured outputs** (JSON schema)~~ (superseded by D41) | Guarantees shape and types; fixes the v3 "silent `\"20%\"` string" class of bugs | v3 fence-stripping + regex `{...}` fallback |
| D9 | Use **prompt caching** for the system prompt | The ~500-line prompt is identical every call, so repeat calls pay ~10% for it | |

## Data
| # | Decision | Why | Rejected |
|---|---|---|---|
| D10 | **PostgreSQL** | Relational data (users → courses → semesters) **and** JSON-heavy; Postgres JSONB indexes the whole document | MySQL (JSON indexing only on chosen paths), SQLite (single file; cloud disks can be wiped), MongoDB (data is relational) |
| D11 | **Shared parse cache keyed by exact SHA-256** of the file + model + prompt version | Owner requirement: outlines change year to year, so even one byte different must be a miss. A hash gives exactly that. A re-exported identical outline is just a safe extra parse. | Matching by course code/name |
| D12 | Cache stores Claude's original answer; each user's edits live in their own `courses` row | One user's typo fix must not change it for everyone | |

## Hosting
| # | Decision | Why | Rejected |
|---|---|---|---|
| D13 | **Azure** (managed services: App Service + Azure Database for PostgreSQL) | Managed, so no OS/HTTPS/patching work; Azure for Students has no credit card | **Render/Railway**: easier, but less control. **Akamai/Linode**: $100 credit expires in 60 days, card required, mostly raw servers. **AWS**: needs a card (surprise-bill risk). **Home server**: not available, and unnecessary. |
| D14 | **Azure for Students** activated: $100 credit, expires **2027-12-17**, no card | | |
| D15 | Budget **CourseIQBudget** created: $5/month, 80% actual-cost email alert, billing-account scope | Early warning. **Note: budgets only email, they don't stop spending.** | |
| D16 | **Infrastructure as Code (Bicep) + deploy/teardown scripts** | On Azure you pay while resources exist; stopping isn't reliable (App Service plan still bills; Postgres auto-restarts after ~7 days). | Leaving it running; stopping resources |
| D17 | **Node.js + Express** backend (**confirmed by owner 2026-12-17**) | Same language as React, so date/grade logic and schemas are shared; the existing test runner is Node; official Anthropic SDK exists | Python/FastAPI (v1 was Python) |
| D18 | Domains are **rented yearly** (can prepay up to ~10 years), not bought once | Fact, for if the owner wants a custom domain | ❓ Q8: buy one or not |

## Auth
| # | Decision | Why | Rejected |
|---|---|---|---|
| D19 | ~~**Sign in with Microsoft**~~ (superseded by D38) using UofC accounts; check **tenant ID**, not just the email ending | Microsoft verifies identity; no passwords stored; one click for students | Own email+password accounts (Prep101 does this: WordPress email/password; more work and weaker). `@ucalgary.ca` sign-up with email verification is the fallback. |
| D20 | **Test the Microsoft login first** (done: blocked → D38) | UofC may require admin consent for outside apps; everything depends on it | |
| D21 | Login alone doesn't prevent abuse, so **quotas, upload limits and spend caps are required** | A real student can still script uploads | Relying on accounts only |

## Product details agreed
| # | Decision |
|---|---|
| D22 | Per-user plate limit, "no whole trays" upload limits, and a monthly "kitchen closes" cap: all agreed |
| D23 | Add a **weight-sum ≠ 100% warning** to the review screen |
| D24 | Save grade calculator scores (v3 keeps them only in React memory) |
| D25 | Planning docs live in `docs/` in the repo as Markdown, plus `CLAUDE.md` is kept up to date |
| D27 | **TypeScript** for the server (owner's choice over the recommended JavaScript) |
| D28 | ~~Frontend stays on Netlify~~ **Superseded by D37** |
| D29 | Claude returns the **test-runner (GT) schema** (owner's choice over keeping the app schema). Consequence: React screens + `calendarUtils`/`gradeCalculator` are rewritten for it; no test adapter needed. |
| D30 | **Run non-stop until ~Dec 2027** (supersedes D2's "off by default" and D16's routine teardown). Reason: Azure free services include **Postgres Flexible Server B1MS 750 h/month for 12 months** (32 GB storage + 32 GB backup) and **App Service F1 always free**, so 24/7 costs ~$0. |
| D31 | Owner's data must survive. Since the DB runs non-stop this is automatic; any future teardown must `pg_dump` to the laptop first and restore on deploy. Running the DB on the owner's PC was rejected (PC must stay on; exposes the home network). |
| D33 | Accuracy bar: **12/12 on critical fields** + honest hold-out score |
| D34 | Limits confirmed: 10 parses/day, 25/semester, $3/month Claude cap, ≤ 5 MB, ≤ 30 pages |
| D35 | **Frontend converted to TypeScript** during the GT-schema rewrite (Phase 4) |
| D36 | **Buy a custom domain** for the frontend (`courseiq.ca`, bought at Wix 2026-12-17). The API stays on `*.azurewebsites.net` because F1 doesn't support custom domains (that needs a paid tier). Add the domain to the Entra app's redirect URIs and the API's CORS list. |
| D37 | **Drop Netlify; frontend on Azure Static Web Apps (Free)** (owner decision 2026-12-17). Free, custom domain + HTTPS included, whole app in one Azure account. Watch: apex-domain DNS at Wix may need a workaround (see 02-architecture → Domain). |
| D38 | **Login = emailed one-time code to `@ucalgary.ca` (passwordless), supersedes D19/D20.** Spike A (2026-12-17): the UofC directory returns "You don't have access" for App registrations *and* for the Entra ID overview, so no app can be registered there or a personal tenant created; outside apps would also likely need admin consent. Same model as Prep101. Emails via Azure Communication Services. Opaque, revocable session tokens (hashed in DB) instead of JWTs; bearer header instead of cookies because frontend and API are on different sites. | Microsoft SSO via own tenant (couldn't create one; consent likely blocked); passwords (more to secure, worse UX); JWT sessions (can't revoke) |
| D39 | **Sessions use sliding expiry: 90 days of inactivity**, refreshed on use (owner wanted to stay logged in indefinitely) | Regular use = never log in again; a forgotten/stolen device dies on its own; logout and "log out of all devices" revoke instantly | Never expire (a leaked token works forever); fixed 30 days (owner found re-login annoying) |
| D40 | Use **ACS Email** despite its announced retirement (2028-09-30), behind a swappable `sendLoginCode()` wrapper | Retirement is after the project horizon (~Dec 2027); stays in Azure; already set up | Resend/SendGrid now (outside Azure); M365 HVE (needs M365 license) |
| D41 | **Plain JSON + server-side validation** instead of strict structured outputs: the server checks every field against the schema, and retries once or returns `AI_INVALID_OUTPUT` | Spike B: the API rejected the GT schema as too large, even with no nullable fields | Splitting into several strict calls (more cost and complexity); shrinking the schema (loses data) |
| D42 | **Letter grade = highest grade whose minimum is reached**; upper bounds ignored (owner, 2026-12-18) | Outlines print upper bounds as 96, 96.99 or 97, and some leave gaps (D to 53%, D+ from 54%) | Storing max as "next minimum - 1" (96.5 gets no letter) |
| D43 | **Store exam end times**; if only a length is given, Claude extracts it and code adds it (owner, 2026-12-18) | Useful on the calendar; code is more reliable at arithmetic | Dropping end times (old prompt rule) |
| D44 | **Relative due dates are computed in code**: Claude returns `due_days_before_next: 1`, the server works out the date (2026-12-18) | Haiku got one of eight ENSF 338 lab dates wrong by a day in run 3 while doing the subtraction itself | Letting Claude calculate (old prompt rule) |
| D45 | **Haiku 5.5 at `high` effort; code does all arithmetic and lookups** (equal shares, week numbers, class times, skipped weeks, relative due dates, email check) (2026-12-18) | Near 12/12 at ~$0.008 per parse (final confirmation pending, see 08); `medium` gave 7-10 of 12 | Sonnet 5.5 (~20x the price, not needed) |
| D46 | **Skip list for recurring items** (`skip_weeks`): weeks the outline excludes stay off the calendar (owner, 2026-12-18) | ENSF 460 quizzes run every Friday except five listed weeks | Showing them as unscheduled |
| D47 | **"Must pass" is its own pass condition** (`must_pass`, no number) (owner, 2026-12-18) | ECON 209 and ENSF 381 give no percentage | Assuming 50% |
| D48 | **When an outline contradicts itself, use the stricter value and warn the student** (`outline_conflicts`) (owner, 2026-12-18) | ENSF 461 says both one and two labs are dropped; never overestimate a grade | Using the more generous value |
| D49 | **Use timetable times when the outline says "during lecture/lab/tutorial"** (`during`) (owner, 2026-12-18) | A lookup, not a guess; only if exactly one such section meets that day | Leaving the time blank |
| D50 | **No calculations in the prompt at all** (owner, 2026-12-18): dropped counts, Mondays of skipped weeks, window closing times (found in the PDF text) and summed weights moved to code. A weekly pattern with no known start becomes `unknown` + hint | Haiku got these right only most of the time; made-up dates must never reach the calendar | Trusting the model; a `window_hours` field (Haiku skipped it); deriving `in_class` in code (tested: 9 wrong vs 1 of 353) |
| D51 | **No build step on the server**: Node 24 runs the TypeScript files directly; `tsc` only checks types (2026-12-19) | Less to set up and deploy | Compiling to `dist/` |
| D52 | **Email addresses with `+` are rejected** at login (2026-12-19) | `name+1@` and `name+2@` reach one inbox, so each would be an extra account with its own quota | Allowing every valid address |
| D53 | **Book $0.02 before each Claude call, replace it with the real cost after** (2026-12-19) | Uploads sent at the same moment can't slip past the daily limit or the monthly cap; a crash counts as spent, never as free | Counting only finished parses |
| D54 | **Cache Claude's answer, run our calculations on every request** (2026-12-19) | Fixing our code or the semester dates also fixes outlines parsed earlier, without paying again | Caching the finished course |
| D55 | **Calendar dates are worked out on every view, never saved** (2026-12-19) | The admin correcting a date, or a student changing lab section, updates every calendar with no repair step | v3's way: saving every generated date and recalculating when something changes |
| D56 | **The website imports its types from the server's code** (2026-12-19) | One definition of a course; if the server's format changes, the website stops compiling instead of breaking for students | Copying the types |
| D57 | **In-class items skip holidays and the term break, not just labs** (2026-12-19) | ENSF 460's 8 Friday quizzes only fit the outline if the break is skipped | Only labs (v3) |
| D58 | **Website on GitHub Pages, not Azure Static Web Apps** (owner, 2026-12-19) | The student subscription only allows West US 3, Norway East, West US, Belgium Central and North Central US; Static Web Apps isn't offered in any of them | Netlify (hosted v3, which had no backend); Cloudflare Pages (needs a nameserver move) |
| D59 | **Server and database in West US** (2026-12-19) | No Canadian region is allowed; West US 3 refused the free B1MS size | Canada Central |
| D26 | **Overall-grade mode** in the grade calculator: per component, the student can enter one overall % (e.g. from D2L) instead of every item. Drop-lowest is skipped in that mode; it counts at full weight like a partly filled component does today; both values are kept when toggling. (Owner request, 2026-12-17) |
