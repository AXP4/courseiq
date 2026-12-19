# 03: Data Model (PostgreSQL)

> Draft, 2026-12-17. Column names are proposals; finalize when writing migrations.

## Tables at a glance

```
users ──< courses >── semesters
            │
            └──> outline_parses  (shared cache; many courses can point at one parse)

users ──< parse_requests  (usage log: quotas + cost tracking)
users ──< sessions        (login sessions)
login_codes               (pending emailed codes, keyed by email)
```

## `users`
One row per person who has verified an emailed code.

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| email | text UNIQUE NOT NULL | Lowercased; domain must be `ucalgary.ca` |
| display_name | text | Optional; the user can set it |
| role | text NOT NULL DEFAULT 'student' | `'student'` or `'admin'`. Admin comes from the `ADMIN_EMAILS` env var, never from the frontend. |
| is_disabled | boolean NOT NULL DEFAULT false | Manual kill switch for an abusive account |
| created_at, last_login_at | timestamptz | |

## `login_codes`
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| email | text NOT NULL | Lowercased; index on (email, created_at) |
| code_hash | text NOT NULL | HMAC-SHA256(code, `CODE_PEPPER`). The plain code is never stored. |
| expires_at | timestamptz NOT NULL | created_at + 10 minutes |
| attempts | int NOT NULL DEFAULT 0 | Dead after 5 |
| used_at | timestamptz | Set on success; single-use |
| request_ip | text | For per-IP rate limits |
| created_at | timestamptz | |

Old rows can be deleted after a day.

## `sessions`
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| user_id | uuid FK → users NOT NULL | |
| token_hash | char(64) UNIQUE NOT NULL | SHA-256 of the bearer token; the token itself is never stored |
| expires_at | timestamptz NOT NULL | Sliding: last use + 90 days (refreshed at most once a day) |
| created_at, last_used_at | timestamptz | |

Logout = delete the row. "Log out of all devices" = delete all the user's rows. Disabling a user = delete their sessions too.

## `semesters`
Set by the admin once per semester; read by everyone. Replaces each student editing dates in v3.

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| season | text NOT NULL | `Winter` / `Spring` / `Summer` / `Fall` |
| year | int NOT NULL | UNIQUE(season, year) |
| first_day_of_classes | date NOT NULL | |
| last_day_of_classes | date NOT NULL | |
| start_of_exams, end_of_exams | date | |
| term_break_start, term_break_end | date | null for Spring/Summer |
| updated_by | uuid FK → users | |
| updated_at | timestamptz | |

The API sends these in camelCase (`firstDayOfClasses`…).

## `outline_parses` (shared parse cache)
Claude's **original** answer for an exact file. Never edited by users.

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| file_sha256 | char(64) NOT NULL | Hash of the exact PDF bytes. **Any byte difference means a different hash, so a cache miss.** |
| model | text NOT NULL | e.g. `claude-haiku-5-5` |
| prompt_version | text NOT NULL | Bump when the prompt or schema changes, so old results get re-parsed |
| result | jsonb NOT NULL | The parsed course JSON |
| input_tokens, output_tokens, cache_read_tokens | int | From the API's `usage` |
| cost_usd | numeric(10,5) | Computed from tokens × price |
| created_at | timestamptz | |

`UNIQUE (file_sha256, model, prompt_version)`. **The PDF itself is not stored**, only its hash. Less storage, less privacy risk.

## `courses`
Each user's **own copy**. Edits here never affect the shared cache or other users.

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| user_id | uuid FK → users NOT NULL | |
| semester_id | uuid FK → semesters NOT NULL | |
| parse_id | uuid FK → outline_parses NULL | Which parse it came from (null if hand-entered) |
| data | jsonb NOT NULL | The course after the user's edits, in the server format (`server/src/parse/schema.ts`) |
| selected_sections | jsonb | `{ "labs": "B02" }`, only for types with more than one section |
| color | jsonb | v3 color preset |
| scores | jsonb | **New:** grade calculator scores, one entry per component (shape below) |
| created_at, updated_at | timestamptz | |

Index: `(user_id, semester_id)`.

**`scores` shape** (supports the "overall grade" mode):
```json
{
  "Lab Assignments": { "mode": "overall", "overall": "92",  "items": ["100", "95", "", "", "", "", "", ""] },
  "Midterm":         { "mode": "items",   "overall": "",    "items": ["78"] }
}
```
- `mode: "items"`: use `items` (v3 behaviour, with drop-lowest).
- `mode: "overall"`: use `overall` as the component's grade directly; drop-lowest is skipped.
- Both values are kept when switching modes, so toggling back doesn't lose typed marks.

## `parse_requests` (usage log)
One row per upload attempt. Powers quotas and the monthly spend cap.

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| user_id | uuid FK → users | |
| file_sha256 | char(64) | |
| size_bytes, page_count | int | |
| outcome | text NOT NULL | `pending` (booked, Claude still working), `cache_hit`, `parsed`, `rejected_file`, `rejected_quota`, `rejected_spend_cap`, `failed` |
| error_code | text | |
| input_tokens, output_tokens | int | 0 for cache hits / rejections |
| cost_usd | numeric(10,5) | 0 for cache hits / rejections |
| created_at | timestamptz | Index `(user_id, created_at)` |

**Queries this enables:**
- Today's parses for a user: `count(*) WHERE user_id=$1 AND outcome='parsed' AND created_at >= today`.
- This month's total spend: `sum(cost_usd) WHERE created_at >= first_of_month`.

**Letter grades:** use only each grade's `min`; the letter is the highest grade whose `min` is reached. `max` is display only, because outlines print it inconsistently and can leave gaps.

**Exam times:** `close_time` holds the end time when stated. If only a length is given, Claude returns `duration_minutes` on the child and the server computes `close_time`.

**Fields added 2026-12-18** (D44-D49). On each child: `due_days_before_next`, `during` (`lecture`/`lab`/`tutorial`/`seminar`), `skip_weeks` (Monday dates a weekly item skips). On each component Claude also reports `dropped_count`. On the course: `outline_conflicts: [{ topic, note }]`, shown as warnings. `pass_conditions.condition` also allows `must_pass`. Claude reports these; the server does the maths (`complete()` in `server/src/parse/complete.ts`).

## Lifecycle note
**Updated 2026-12-17:** the database runs **non-stop** (free tier), so data simply persists and nothing is wiped. Migrations create the schema once and the admin enters semesters through the app. If the database is ever torn down and rebuilt, `pg_dump` it to the owner's laptop first and restore it after.

**Schema note:** `outline_parses.result` and `courses.data` hold the **test-runner (GT) schema** (see CLAUDE.md → "Test Runner Schema"), not the v3 app schema.
