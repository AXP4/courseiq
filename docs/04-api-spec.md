# 04: API Spec

> Draft, 2026-12-17. All routes are under `/api`. JSON unless noted.

## Conventions
- **Auth:** every route except `GET /api/health` and the two `/api/auth/*-code` routes requires `Authorization: Bearer <session token>`. The server checks it on **every** request ([02-architecture.md](02-architecture.md) → Authentication). Checking it only at login would let anyone call the API directly.
- **Error format** (always):
  ```json
  { "error": { "code": "QUOTA_EXCEEDED", "message": "Human-readable text", "retryAfterSeconds": 3600 } }
  ```
- `retryAfterSeconds` is only set for retryable errors. The frontend shows a countdown for those and a plain message otherwise. This keeps v3's **transient vs. non-retryable** split.

## Endpoints

| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | `/api/health` | anyone | `{ ok: true }`. Used by the frontend to detect "backend offline" |
| POST | `/api/auth/request-code` | anyone | `{ email }` → emails a 6-digit code. Always `200 { ok: true }` for any well-formed `@ucalgary.ca` address. Errors: 400 `NOT_UCALGARY_EMAIL`, 429 `RATE_LIMITED` (with `retryAfterSeconds`), 502 `EMAIL_FAILED` |
| POST | `/api/auth/verify-code` | anyone | `{ email, code }` → `200 { token, expiresAt, user }`. Errors: 400 `CODE_INVALID` (wrong, expired or used; one generic code so it leaks nothing), 429 `TOO_MANY_ATTEMPTS` / `RATE_LIMITED` |
| POST | `/api/auth/logout` | user | Deletes the current session |
| POST | `/api/auth/logout-all` | user | Deletes all of the user's sessions ("log out of all devices") |
| GET | `/api/me` | user | Profile, role, usage: `{ parsesToday, dailyLimit, parsesThisSemester, semesterLimit }` |
| GET | `/api/semesters` | user | All admin-set semesters |
| PUT | `/api/semesters/:season/:year` | **admin** | Create/update a semester's dates. Errors: 403 `ADMIN_ONLY`, 400 `INVALID_DATES` |
| DELETE | `/api/semesters/:id` | **admin** | Delete a semester nobody has courses in. Error: 409 `SEMESTER_IN_USE` |
| POST | `/api/parse` | user | Upload a PDF (raw body) and get the parsed course. **Doesn't save it.** |
| GET | `/api/courses?semesterId=…` | user | The user's courses in a semester |
| POST | `/api/courses` | user | Save a confirmed course: `{ semesterId, parseId, data, selectedSections, color }` |
| PATCH | `/api/courses/:id` | owner of course | Update `data`, `selectedSections`, `color`, `scores` |
| DELETE | `/api/courses/:id` | owner of course | Delete |
| DELETE | `/api/courses` | user | Delete all of the user's own courses |

Users can only read and change **their own** courses. The server checks `course.user_id === currentUser.id`, never trusting an ID sent by the browser. Someone else's course gives 404, the same as one that doesn't exist.

Courses are checked with the same schema as Claude's answers (400 `INVALID_COURSE`), up to 300 kB each and 20 per semester (409 `TOO_MANY_COURSES`). PATCH only changes the fields that are sent. Shapes: `server/src/shapes.ts`.

## `POST /api/parse`: the pipeline (in this order)
> Built 2026-12-19 in `server/src/parse/`. The body is the raw PDF (`Content-Type: application/pdf`), not a form.

Cheap checks run first, and the only step that costs money (Claude) runs last.

```
 1. Session token valid, user not disabled                 → 401 UNAUTHENTICATED / 403 ACCOUNT_DISABLED
    More than 60 uploads an hour                           → 429 RATE_LIMITED
 2. Size ≤ 5 MB                                            → 413 FILE_TOO_LARGE
 3. Starts with "%PDF-" and can be opened                  → 400 NOT_A_PDF
 4. Page count ≤ 30                                        → 422 TOO_MANY_PAGES
 5. SHA-256 → outline_parses (hash + model + prompt_version). Hit → free, doesn't count toward limits.
    Same file being read right now for someone else        → wait for that answer
 6. Limits, checked one request at a time:
      25 per semester (Jan-Apr, May-Aug, Sep-Dec)         → 429 QUOTA_EXCEEDED (no countdown)
      10 per day (Calgary time)                           → 429 QUOTA_EXCEEDED (retryAfterSeconds = until midnight)
      month's spend + $0.02 > MONTHLY_CAP_USD             → 503 SPEND_CAP_REACHED
    Then book $0.02 as a 'pending' row, so parallel uploads can't slip past.
 7. Call Claude (170 s limit; Azure cuts requests at 230 s)
      busy                                                → 503 AI_BUSY (retryAfterSeconds), free
      timeout / lost connection                           → 502 AI_UNAVAILABLE (booking stays: it may have been billed)
      refused / cut off / wrong shape                     → 502 AI_REFUSED / AI_TRUNCATED / AI_INVALID_OUTPUT
 8. Save Claude's checked answer to outline_parses; replace the booking with the real cost
 9. Not a course outline                                   → 422 NOT_AN_OUTLINE (remembered, so it's paid for once)
10. complete(): all arithmetic and lookups, on every request (so fixes also reach old parses)
11. 200 { parseId, cached, course, firstWeek, warnings }
```

Everything that cost money counts toward the limits, including failed parses. Every outcome writes a `parse_requests` row. `prompt_version` is a hash of the prompt, so it changes by itself.

**Warnings:** `WEIGHTS_NOT_100` (sum outside 99-101) and `OUTLINE_CONFLICT` (from `outline_conflicts`). The website itself refuses an outline from another semester. `firstWeek` is the Monday of week 1: from the admin's dates, or a usual date until those exist.

`course` uses the **test-runner (GT) schema** (see CLAUDE.md → "Test Runner Schema").

## Frontend behaviour for errors
| Code | UI |
|---|---|
| `QUOTA_EXCEEDED`, `AI_BUSY` | Countdown, then Retry unlocks (as in v3) |
| `AI_UNAVAILABLE`, `AI_TRUNCATED`, `AI_INVALID_OUTPUT` | Message + Retry button |
| `NOT_A_PDF`, `FILE_TOO_LARGE`, `TOO_MANY_PAGES`, `NOT_AN_OUTLINE`, `SPEND_CAP_REACHED`, `AI_REFUSED` | Message only, no retry |
| Network error on `/api/health` | "Demo backend is offline" banner |

As in v3, files in one batch fail independently.
