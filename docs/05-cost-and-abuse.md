# 05: Cost & Abuse Protection

> Draft, 2026-12-17. Hard limit from the owner: **$5/month total.**

## The principle
**Login answers "who are you?" Limits answer "how much can you do?"** You need both. A real UofC student can still script 1,000 uploads, and only limits stop that.

## The layers

| Layer | What | Where it's enforced |
|---|---|---|
| 1. Who | Emailed code to a `@ucalgary.ca` inbox; session token checked on every request; rate limits on code requests/guesses | Server, every request |
| 2. How much per person | **10 parses/day, 25 per semester** per user (cache hits are free and don't count) | Server, from `parse_requests` |
| 3. How big per upload | PDF only (checked by `%PDF-` magic bytes), **≤ 5 MB, ≤ 30 pages** | Server, before Claude is called |
| 4. Monthly total (ours) | **Claude spend cap: $3/month** (env var `MONTHLY_AI_CAP_USD`); when reached, `/api/parse` returns `SPEND_CAP_REACHED` | Server, sum of `parse_requests.cost_usd` |
| 5. Monthly total (Anthropic's) | Set a **spend limit in the Claude Console** slightly above our cap, as a backstop if our code has a bug | Anthropic Console |
| 6. Azure | Budget **CourseIQBudget**: $5/month, email at 80% actual spend ✅ **already created** | Azure Cost Management |
| 7. Azure safety net | Stay inside free SKUs; no credit card on Azure for Students (worst case = credit used up, not a bill). Teardown is no longer routine since the app runs non-stop. | Bicep config + owner |
| 8. Manual | `users.is_disabled` flag; `AI_PARSING_ENABLED=false` env var kill switch | Server |

All numbers are starting guesses and are easy to change via env vars.

**Important:** the Azure budget (layer 6) **only sends an email. It doesn't stop anything.** Because the site is online all the time, layers 2–5 (quotas, upload limits, spend caps) matter more: strangers may find the URL.

## Cost estimates (rough, verify with real usage logs)

**Claude Haiku 5.5:** $0.10 per million input tokens, $0.50 per million output tokens (prompts up to 100K tokens).

One parse of a ~10-page outline, very roughly:
- Input: ~9K prompt tokens (cached after the first call, about 10% price) + PDF pages → say 20–40K tokens → **≈ $0.002–0.004**
- Output: JSON + adaptive thinking → say 5–15K tokens → **≈ $0.003–0.008**
- **≈ 1 cent or less per parse.** A $3 cap is roughly 300+ parses. Cache hits cost $0.

For comparison: Sonnet 5.5 is ~20× more per parse, Opus 5.5 ~40×.

**Azure:** expected **~$0/month running non-stop**, because both pieces are inside the free amounts:
- Postgres Flexible Server **B1MS**: 750 h/month free for 12 months (one server 24/7 = ≤ 744 h), 32 GB storage, 32 GB backup.
- App Service **F1**: always free (10 apps, 1 GB, 1 hour/day CPU).
- Outbound bandwidth: 15 GB (12-month) + 100 GB (always) free.

Anything beyond that comes out of the student credit (expires 2027-12-17). **The free amounts only apply to the exact SKUs above**: B1MS, ≤ 32 GB, no high availability, no geo-redundant backup, one server.

## Things that would blow the budget (and the guard)
| Risk | Guard |
|---|---|
| Someone uploads a 600-page textbook | 30-page / 5 MB limits |
| A script spams uploads | Per-user quotas + per-IP request rate limit on `/api/parse` |
| Same outline uploaded by many people | Shared parse cache (free after the first) |
| A bug loops Claude calls | Monthly cap in code + Claude Console spend limit |
| Accidentally creating a paid SKU (bigger DB, HA, second server) | Budget email at 80%; check Cost Management after any Azure change; no card, so worst case is losing credit |
| Prompt changes force a re-parse of everything | Fine. It's only re-parsed when someone uploads again. |

## Anthropic key handling
- The key lives **only** in App Service app settings (and a local `.env` that's git-ignored).
- Never sent to the browser, never logged, never committed.
- Use a dedicated key for CourseIQ so it can be revoked alone.
