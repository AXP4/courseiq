# CourseIQ — Developer Reference

## ⚠️ Current Status — Read First (updated 2026-12-19)

- **`courseiq/` and `server/` are v4** (React + TypeScript website, Express server, Postgres, Claude Haiku), live at https://courseiq.ca. v3's screens and prompt are in git history and `archive/`.
- **v4 decisions so far:** server in **TypeScript**; frontend on **GitHub Pages** (Azure Static Web Apps is blocked for the student account, D58; Netlify dropped); Claude outputs the **test-runner (GT) schema** (so React screens + calendar/grade utils get rewritten for it); the app **runs non-stop until ~Dec 2027** because Azure free services cover it (Postgres Flexible Server **B1MS** 750 h/month for 12 months, ≤ 32 GB, no HA/geo-backup; App Service **F1** always free); accuracy bar **12/12 on critical fields** + hold-out score; limits 10/day, 25/semester, $3/month Claude cap, ≤ 5 MB / ≤ 30 pages; **frontend also moves to TypeScript** during the rewrite; custom domain **`courseiq.ca`** (bought at Wix 2026-12-17, domain only) goes on the frontend only (F1 can't use custom domains); old code moved to `archive/`.
- **v4 progress:** Phase 1 spikes done. Code email reaches the UofC inbox. **Haiku 5.5 at `high` effort: all critical fields right on all 17 outlines** in nine saved runs re-graded with the final code (~US$0.008 each); only the `in_class` label still slips now and then. Run from `server/`: `node --env-file=.env spikes/parse.mjs --run=NAME [IDs]`; add `--rescore` to re-score a saved run without API calls. Claude only reports what the outline says; arithmetic and lookups are in `server/src/parse/complete.ts` (D43-D50); never ask Claude to calculate. The 5 Fall 2026 outlines and keys (`courseiq/test/ground_truth_fall2026.mjs`) are gitignored because they name real staff; without them the checker uses the other 12. Owner accepted this accuracy on 2026-12-19 and skipped the hold-out test, so never claim a score on unseen outlines. **Phase 2 (server + login) is built** on branch `feat/v4-server`: Express in `server/src/`, SQL in `server/migrations/`, tests in `server/test/`. Run `npm run dev` in `server/` (starts its own Postgres on port 5433, then the API on 3001) and `npm run dev` in `courseiq/` (forwards `/api` to it). `npm test` and `npm run typecheck` in `server/`. With no `ACS_*` settings, login codes print in the terminal. **Phase 3 (parsing on the server)**: `server/src/parse/` (`routes.ts` = limits, cache and cost; `prompt.ts`; `schema.ts` = shape check; `complete.ts` = all arithmetic). **Phase 4 (courses, semesters, scores) is built** too: the website is TypeScript, uses the server's format everywhere, and saves courses and marks to the account; the admin sets semester dates in Settings → Semester dates. `MONTHLY_CAP_USD` in `server/.env` is the monthly AI budget (default 3). Next: Phase 5 is mostly covered by `spikes/parse.mjs`, then Phase 6. **v4 is hosted since 2026-12-19**: https://courseiq.ca, API https://courseiq-api.azurewebsites.net; how to update it is in `docs/06-build-plan.md` → Phase 6. `server/spikes/` holds the parsing experiments; the Claude key is in `server/.env` (gitignored). Output is plain JSON validated by the server (D41).
- **v4 plan:** **Node.js + Express** backend (confirmed) on **Azure** (App Service + PostgreSQL), grade calculator gets an **"overall %" mode per component** (enter D2L's overall instead of each item; see `docs/03-data-model.md` → `scores`), **Claude Haiku 5.5** (`claude-haiku-5-5`) called server-side with one owner key, **passwordless login by emailed 6-digit code to `@ucalgary.ca`** (Microsoft SSO was tried and blocked by UofC IT, D38; emails via Azure Communication Services), admin-set semester dates, shared parse cache by exact file SHA-256, per-user quotas, $5/month cap, and optional **Bicep** rebuild scripts (it runs non-stop on Azure's free tier).
- **All v4 planning lives in [`docs/`](docs/README.md).** Start with `docs/README.md`, then `docs/08-open-questions.md` (unanswered owner decisions). `docs/07-decision-log.md` records every decision and why, so don't re-litigate settled choices.
- Azure runs on a student subscription: stay inside the free SKUs. A $5/month budget alert exists, but budgets only email and never stop spending.

## What It Is

CourseIQ is a web app for University of Calgary students. It reads course outline PDFs with Claude, then shows a semester calendar with worked-out due dates, a per-course grade calculator with drop-lowest logic, and passing requirements. Courses and marks are saved to the student's account.

Target user: UofC undergrad managing 4–6 courses per semester.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Website | React 18, TypeScript, Vite 5, Tailwind CSS 3 |
| Server | Node 24 (runs TypeScript directly), Express 5, zod 4 |
| Database | PostgreSQL (local: port 5433) |
| AI | Claude Haiku 5.5, called by the server only |

| Where | Command | What |
|---|---|---|
| `server/` | `npm run dev` / `npm test` / `npm run typecheck` | Database + API on 3001 / tests |
| `courseiq/` | `npm run dev` / `npm test` / `npm run typecheck` | Website on 5173 / unit tests for the calendar and grade maths |

---

## Project Layout

```
courseiq/src/
  main.tsx → AuthGate.tsx → App.tsx   App holds semesters, courses and the current screen; every save goes through it
  types.ts                 re-exports the server's types (types only, so no server code ends up in the website)
  components/
    AuthGate, LoginScreen  login; "server is offline" screen
    Dashboard, CourseCard  semester picker, course cards, calendar filter
    CourseUpload           PDF upload → SectionPicker → ConfirmationScreen
    ConfirmationScreen     review and edit before saving; warns when weights don't add up to 100
    FocusedCourseView      one course: info, grade calculator, calendar
    Calendar, UndatedItems calendar by month; "No date yet" list, where the student fills in dates
    DateFields             the one date editor (once / weekly / every 2 weeks)
    GradeCalculator        marks, "Each item ↔ Overall %", "What do I need?"; saves by itself
    SemesterAdmin          admin only: each semester's dates
    Settings, Modal, SectionPicker
  utils/
    api.ts                 every call to the server, typed
    schedule.ts            course + semester → calendar events and undated items; changes to dates
    grades.ts              grade maths
    course.ts              sections, item kinds, names, weights, blank items
    dates.ts, holidays.ts, semesters.ts   date maths in UTC text, UofC closed days, weeks and suggested dates
    sampleCourse.ts, devMode.ts           developer mode
courseiq/test/
  schedule.test.ts, grades.test.ts        unit tests (npm test)
  ground_truth.mjs, ground_truth_fall2026.mjs   answer keys for 17 outlines
  runner.mjs               the old Groq runner; its compare() is still used by server/spikes/parse.mjs
  outlines/                the PDFs (filename must contain the ID, e.g. ENSF338.pdf)
server/
  src/app.ts               routes; auth.ts, semesters.ts, courses.ts, parse/
  src/shapes.ts            what the website saves and loads (zod), and its types
  migrations/              SQL, run automatically on start
  test/                    one test database per file (add new ones to scripts/db.mjs)
  spikes/                  parsing experiments
archive/                   v1 Python, v2 Groq, v3 Gemini code (see archive/README.md)
docs/                      v4 planning docs
netlify.toml               live v3 site only; archive it when v4 ships
```

---

## Saved Data

There is one course format everywhere: the one below ("Test Runner Schema"), checked by `server/src/parse/schema.ts`.

```ts
SavedCourse = {
  id, semesterId,
  data: Course,                       // the student's own copy, with their edits
  selectedSections: { labs: "B02" },  // only types with more than one section
  color: { bg, light, text, border },
  scores: { "Labs": { mode: "items" | "overall", overall: "92", items: ["100", ""] } }  // marks as typed
}
Semester = { id, season, year, firstDayOfClasses, lastDayOfClasses, startOfExams, endOfExams, termBreakStart, termBreakEnd }
```

Browser `localStorage` only holds `courseiq_session` (login token), `courseiq_semester_id` (last semester viewed) and `courseiq_dev_mode`.

---

## Test Runner Schema (the one course format, used everywhere)

```js
{
  course_code: "ENSF 338",
  course_name: "Practical Data Structures and Algorithms",
  semester: "Winter 2026",
  year: 2026,
  term_start_date: null,
  term_end_date: null,

  sections: {
    lectures: [{ section_id: "L01", type: "lecture", meeting_days: ["Tuesday","Thursday"],
                 meeting_time: "08:00-09:15", location: "ICT 319", carries_attendance: false }],
    labs:      [{ section_id: "B01", ... }],
    tutorials: [],
    seminars:  []
  },

  instructors: [{
    name: "Maan Khedr",
    email: "maan.khedr@ucalgary.ca",
    phone: "4038052171",
    office: "ICT205",
    office_hours: null,
    sections: { lectures: ["L01"], labs: ["B01"], tutorials: [], seminars: [] }
    // "ALL" = instructor covers every section of that type
    // []    = instructor has no role in sections of that type
    // ["L01","L02"] = instructor is specifically assigned to those sections
  }],

  teaching_assistants: [{
    name: "Jialin Yang",
    email: "jialin.yang@ucalgary.ca",
    phone: null, office: null,
    sections: { lectures: ["L01"], labs: ["B01"], tutorials: [], seminars: [] }
  }],

  grading_components: [{
    name: "Lab Assignments",
    weight_percent: 40,
    counting_system: "all" | "drop_lowest_x" | "best_x" | "points_cap",
    total_count: 8, counted_count: 6, unknown_total: false,
    points_max: null,        // for points_cap only
    points_available: null,  // for points_cap only
    equal_weight: true,
    children_weight_type: "course",  // "course" = weight is % of final grade
    weight_reallocation: [
      { trigger: "missed", condition_note: "...", from_assessment: "...", to_assessment: "...",
        from_weight: 15, to_weight: null }
    ],
    children: [{
      name: "Lab Assignment 1",
      weight_percent: null,   // null when equally split from parent
      points_value: null,
      modality: "in_person" | "online" | null,
      in_class: false,
      requires_section_selection: false,
      requires_student_choice: false,
      date_source: "explicit" | "computed_from_pattern" | "week_number" | "unknown",
      // explicit:
      open_date: "2026-01-26", open_time: null,
      close_date: "2026-02-01", close_time: null,
      // computed_from_pattern:
      open_day_of_week: null, close_day_of_week: "Sunday",
      frequency: "weekly" | "biweekly",
      starts_week: 2,
      // week_number:
      open_week: null, close_week: 4,
      // always:
      date_hint: null   // freeform string when date_source="unknown" and some date language exists
    }]
  }],

  grade_scale: [{ letter: "A+", min: 96, max: 100 }],

  pass_conditions: [{
    assessment_name: "Final Exam",
    condition: "min_percent" | "min_grade" | "must_pass" | "attempt_all" | "submit_all",
    value: 50,   // number for min_percent, letter string for min_grade, null for others
    note: "Must earn 50% on the final exam."
  }],

  late_policy: "verbatim text or null",
  ai_policy: "verbatim text or null"
}
```

---

## Parsing Rules

The prompt is `server/src/parse/prompt.ts`. Claude only reports what the outline says; all arithmetic and lookups are in `complete.ts` (D50). Changing the prompt changes `PROMPT_VERSION`, so every outline is paid for again once.

- Section codes: L = lecture, B = lab, T = tutorial, S = seminar. Day codes: M, T, W, **R = Thursday**, F.
- `counted_count = total_count − dropped_count`, never the drop count itself.
- Unknown total ("lowest 4 dropped", no total): `unknown_total: true`, `total_count` = the drop count, `counted_count: 0`.
- `close_day_of_week === open_day_of_week` means due **the same day** (v3 read it as a week later).

---

## Parsing Rules — Test Runner Prompt (`PARSE_PROMPT_V2` in `runner.mjs`)

`PARSE_PROMPT_V2` is defined directly inside `runner.mjs` (not in `gemini.js`). It targets the **new GT schema** (sections object, instructors array, grading_components with children). Key differences from the app prompt:

- `ai_policy` and `late_policy` are verbatim strings (not enums)
- `date_source` has a 4th value: `"week_number"` for "Week 4 Thursday" style references
- `pass_conditions` is a structured array, not a string array
- `counting_system` replaces `dropLowest`/`unknownTotal`/`countedCount` with a single enum
- `sections` is a nested object, not a flat array
- Instructor/TA classification: people under "Instructor"/"Course Instructor"/"Course Coordinator" headings → `instructors[]`; people under "Teaching Assistants"/"TAs"/"TA Information"/"Lab Instructors"/"Seminar Instructors"/"Seminar Facilitators"/"Graduate Teaching Assistants" headings → `teaching_assistants[]`. The section heading is the ONLY classifier — timetable appearance does not determine the list.
- `sections.{lectures,labs,tutorials,seminars}`: `["ALL"]` when the outline does NOT explicitly assign this person to specific section codes; `["L01","L02"]` when the outline explicitly maps them to those codes; `[]` if none

**FORBIDDEN additions in V2:**
- Swap instructors and TAs (the heading in the document is the only classifier)
- Use `["ALL"]` in `instructor.sections` when the outline explicitly assigns this person to specific section codes
- Store `"TBA"` in email fields (use null)
- Store session end time as `close_time` for in-person assessments

---

## Boilerplate Stripping (`stripBoilerplate`)

Strips before sending to Groq in both app (`CourseUpload.jsx`) and test runner (`runner.mjs`).

Cut triggers (case-insensitive, first match wins):
- `"ACADEMIC MISCONDUCT"`
- `"FREEDOM OF INFORMATION AND PROTECTION OF PRIVACY"`
- `"SSE ADVISING AND POLICIES"`

Safety: if stripping removes >70% of text, return original unchanged.

---

## Calendar (`schedule.ts`)

**Nothing is stored.** `scheduleOf(course, semester)` works out every event on each view, so corrected semester dates or another lab section apply at once (D55).

- **Repeating items:** start in the week of the real first date if there is one, else `starts_week`. They stop at the item count or the last day of classes.
- **Labs and in-class items** skip holidays and the term break and keep their count (they move to the next free week). Labs also skip midterm days. Other deadlines stay put and get a ⚠ note.
- **"Week 4"** (`week_number`) and **"week of January 26"** (one date in `date_hint`) become dates using the item's weekday or the student's own section. Two dates in one hint: ask the student.
- **In a lab/tutorial:** day and time come from the chosen section. With one section there's nothing to choose. Not chosen yet → "Pick your section".
- **One event or two?** Something you sit through (exam, quiz, lab, in class, up to 4 hours) is one event with an end time. An online window is "Opens" + "Due".
- **Warnings:** a date on a holiday or in the break; an explicit lab date on a weekday the section doesn't meet.
- **Removing** one week of a repeating item adds it to `skip_weeks`. Removing "Lab 3" renumbers the later ones and repairs "due the day before the next lab".
- Dates are `YYYY-MM-DD` text and the maths is in UTC, so daylight saving can't shift a day.

---

## Grade Calculator (`grades.ts`)

- `componentResult(component, score)` is the only place a component gets its grade; overall mode returns the overall mark and skips drop-lowest.
- A component with no marks is left out. Once it has one, **empty boxes count as 0**, and "What do I need?" treats it as finished (kept from v3).
- Drop-lowest: on a tie the later mark is dropped. If all the marks that count are 100, the rest is shown as dropped.
- Items with their own different weights (COMS 363 quizzes: 10/20/10) count by weight.
- Letter grade: the highest grade whose `min` is reached; `max` is ignored (D42).
- Marks save 0.6 s after typing, and at once when leaving the page or tab. Saves go out one by one.

---

## Holidays and semester dates

`holidays.ts` lists UofC's closed days, including Labour Day, Truth and Reconciliation Day, Heritage Day and Easter Monday (the first three were missing in v3). `semesters.ts` suggests dates to the admin: the Registrar's published ones for Spring 2026 to Winter 2027, otherwise typical ones. Source: https://www.ucalgary.ca/registrar/dates

---

## Upload Flow

1. Up to 3 files at a time → `POST /api/parse` (limits, cache and cost: `docs/04-api-spec.md`)
2. An outline from another semester is refused on the website
3. `withItems()`: a component without items gets one, so it shows up as "No date yet"
4. SectionPicker, if any type has more than one section → ConfirmationScreen → `POST /api/courses`
5. Later edits are shown at once and saved in the background; if a save fails, the app says so and reloads the server's version

If some files fail, the student can retry them or continue with the rest.

---

## Retired Files (kept for archive / design history)

| File | Reason retired |
|---|---|
| `src/utils/preExtract.js` | (no longer in repo) Regex cross-check built for Groq; redundant with Gemini's accuracy |
| `src/utils/conflictResolution.js` | (no longer in repo) Conflict resolution between LLM output and pre-extractor |
| `pdfExtract.js` (now `archive/v2-groq/`) | Raw PDF text extraction (pdfjs-dist); only needed for pre-extractor |
| `groq.js` (now `archive/v2-groq/`) | Backward-compat shim that re-exported from gemini.js |
| `app/` (now `archive/v1-python/app/`) | v1 Python/FastAPI rule-based parser |

Moved to `archive/` on 2026-12-17 (not deleted). They document the design evolution from rules → Groq + regex cross-check → Gemini-direct. Nothing imports them. `test/runner.mjs` still lists `src/utils/groq.js` as a watch-mode fallback path (harmless; the runner is rewritten in v4 Phase 5).

---

## Old Groq Test Runner

History, except `compare()` and the answer keys. To check Claude, use `server/spikes/parse.mjs`.

### Running

```bash
# API key — set one of:
#   GROQ_API_KEY env var
#   courseiq/.env.test  containing:  GROQ_API_KEY=gsk_...

npm run test:outlines                     # run all outlines once
npm run test:outlines -- --no-cache       # bypass cache, force fresh API calls
npm run test:outlines -- --only-failing   # skip tests that passed on the last run
```

### PDF Placement

`courseiq/test/outlines/<filename>.pdf` — filename must contain the test ID as a substring (e.g. `ENSF338-WINTER2026.pdf` matches ID `ENSF338`). Fallback: runner auto-scans `uploads/` by searching PDF text for the course code.

### How the Runner Works

The runner is fully self-contained in `runner.mjs`. It does **not** import from the app's `src/` directory.

1. **Discovers PDFs** — scans `test/outlines/` by filename, then `uploads/` by text search
2. **Extracts raw PDF text** via `pdf-parse` (`pdfText()`)
3. **Pre-extracts** structured data from raw text without LLM (`preExtract()`) — see Pre-Extractor section
4. **Strips boilerplate** (`stripBoilerplate()`)
5. **Checks cache** — `test/outlines/.cache/<ID>.json`. Returns cached result with `[cached]` tag. Bypass with `--no-cache`
6. **Calls Groq API** (`PARSE_PROMPT_V2`, `llama-3.3-70b-versatile`, temperature 0, max_tokens 8192). Retries on rate limits, truncates on oversized requests
7. **Writes cache** after successful API call
8. **Merges** Groq result with pre-extracted data (`mergePreExtracted()`)
9. **Adapts** merged JSON to test schema via `adapt()` (handles both old and new schema formats)
10. **Compares** against ground truth (`compare()`), returns `{ failures, warnings }`
11. **Partitions** failures into pre-extractor vs LLM categories (`partitionFailures()`)
12. **Reports** per-test: `pre [ code ✓ name ✓ sem ✓ scale ✓ instr ✓/✗N tas ✓/✗N ] │ llm N failed`

Total failures = pre-extractor failures + LLM failures. Pre-extractor failures = instructor/TA presence mismatches when pre attempted that category.

### Pre-Extractor (`preExtract`, `mergePreExtracted`)

Runs on raw (unstripped) PDF text before calling Groq. Extracts high-confidence fields using regex, then merges with Groq's output.

#### `extractCourseHeader(text)`

Scans first 2000 chars:
- **course_code**: regex `\b([A-Z]{4,5})\s+(\d{3})(?![A-Z\d])` — 4–5 letter dept + 3-digit number
- **semester**: regex `(Winter|Spring|Summer|Fall)\s+(20\d{2})`
- **course_name**: text immediately after the course code on the same line, or the next non-empty line. Strips trailing semester labels. Converts all-caps to title case. Rejects if fewer than 50% of words start with capital (boilerplate filter).

#### `extractGradeScale(text)`

Six format detectors (all applied, best by unique-letter count wins):
- F1: `"A+ 96-100"` (letter then range)
- F2: `"96-100 A+"` (range then letter)
- F3: `"A+ T ≥ 96.0%"` (letter + threshold)
- F4: `"95.0% ≤ T < 98.0%"` (Schulich lower-bound format)
- F5: collapsed two-row table (`"A+AA-B+..."` then `"9590858075..."`)
- F6: `"A+95%100%"` (PDF column-merge, letter then min% max%)

Returns `null` if fewer than 4 grades found (low confidence — Groq fallback used).

#### `extractPeople(text, type)`

`type` = `"instructor"` or `"ta"`. Finds the relevant section, applies preprocessing, then runs four strategies in order.

**Section detection:**
- Instructor: searches for numbered `"\d+\. Course Instructors"` first (Schulich PDFs), falls back to first occurrence of `"instructor"` / `"course coordinator"`. Section ends at first "teaching assistant" / "course description" / "learning outcome" heading (max 5000 chars).
- TA: searches for `"teaching assistants?"` / `"t.a. information"` / `"lab instructors?"` / `"seminar instructors?"` / `"seminar facilitators?"` / `"graduate teaching assistants?"` etc. (max 6000 chars).

**Preprocessing (applied to section text in order):**
1. Reconstruct emails broken after `@`: `"ucalgary.\nca"` → `"ucalgary.ca"`
2. Reconstruct emails broken before `@`: `"nbart\nley@ucalgary.ca"` → `"nbartley@ucalgary.ca"` (lowercase prefix only)
3. CamelCase split: `"DanielKwok"` → `"Daniel Kwok"`
4. Name/email separation (lookbehind `(?<=\s)`): `"Boma Alaliboboma.alalibo@"` → `"Boma Alalibo boma.alalibo@"` — only fires after a space, not at start of line
5. Email TLD / next name: `".caBartley"` → `".ca\nBartley"`

**Strategy 0a** — firstName + email on one line, lastName on next line:
`"Deanna deanna.burgart1@ucalgary.ca\nBurgart"` → `name: "Deanna Burgart", email: "deanna.burgart1@ucalgary.ca"`

**Strategy 0** — name and email on the same line:
`"Denis Onen donen@ucalgary.ca"` → match. Returns early if any people found.

**Strategy 1** — explicit "Name: X" + "Email: Y" keyword pairs within 200 chars. Returns early if any found.

**Strategy 2** — find all emails, look back ≤150 chars for a multi-word capitalized name. Before applying the name regex, strip trailing noise lines from the lookback window: blank lines, digit/phone sequences (e.g. "403-220-5555"), and room codes (e.g. "ICT 411", "ST 036") that appear between the name and email in column-dump PDFs.

**`finalize()`** — called before each early return and at the end:
1. **Expand truncated emails** (only when prefix ≤ 3 chars): searches full PDF text for the shortest email that ends with the same suffix. `"ley@ucalgary.ca"` → shortest match → `"nbartley@ucalgary.ca"`.
2. **Strip first-name prefix**: if email starts with lowercase(firstName) immediately followed by a letter (no separator), strips it. `"Norm Bartley"` + email `"normnbartley@"` → strip `"norm"` → `"nbartley@ucalgary.ca"`.

#### `mergePreExtracted(groqResult, pre)`

Merge rules:
- `course_code`, `course_name`, `semester`: pre wins if non-null
- `grade_scale`: pre wins if confidence threshold met
- **Instructors**: if pre found any (`pre.instructors.length > 0`): use pre's names. For email/phone/office/sections, look for a match in Groq's `instructors[]` first, then fall back to Groq's `teaching_assistants[]` (handles cases where Groq misclassified an instructor as a TA). Groq's email wins over pre's email when a match is found; pre's email is fallback. Groq-only instructors (no pre match) are appended.
- **TAs**: same pattern as instructors.

### Compare Logic (`compare`)

Checks in order: course_code, course_name, semester, section schedule (meeting_days, meeting_time, carries_attendance), instructors (presence, email, section assignments), TAs (presence, email), grading_components (weight, counting_system, counts, points_cap), children (date_source, explicit dates, pattern fields, week_number fields, modality, in_class, requires_*, weight_percent, date_hint), grade_scale (min only, within 0.5%), pass_conditions (condition type + value), ai_policy (fuzzy match, 70% word overlap), late_policy (fuzzy match, 70% word overlap).

Non-critical fields (phone, office, office_hours, weight_reallocation, date_hint) are **warnings** not failures.

Name similarity: Jaccard on word sets (words > 2 chars, plus any word containing a digit), threshold ≥ 0.3. Failure lists from before 2026-12-18 are unreliable for numbered items (Lab 1, Lab 2…).

---

## The Ground Truth Outlines (12 below + 5 from Fall 2026)

Fall 2026, in `ground_truth_fall2026.mjs` (gitignored): ENSF 460 (quizzes every Friday except five weeks; contradictory AI policy), ENSF 461 (outline says both 1 and 2 labs dropped; we use 1 and warn), ENSF 462 (all dates explicit), ECON 209 (no grade scale printed; must pass final), ENSF 480 (weekly assignments with no dates).

**Emails:** UofC usernames stop at 20 characters, so `gayashani.witharanag@` and `seyedehmaryam.mousav@` are correct. Don't "fix" them.

| ID | Course | Semester | Key notes |
|---|---|---|---|
| PHYS365 | PHYS 365 Acoustics, Optics and Modern Physics | Spring 2026 | Single instructor, no TAs. Lab component uses `drop_lowest_x` (5 total, 4 counted). `carries_attendance: false` on all lab sections. |
| COMS363 | COMS 363 Professional and Technical Communication | Summer 2026 | Fully async online — no scheduled lectures. Individual quiz weights (10/20/10%). AI permitted with restrictions. pass_condition: must submit Group Final Report. |
| GRST205 | GRST 205 Introduction to Greece and Rome | Spring 2026 | Web-based lecture. AI Debate has `requires_student_choice: true` (2 options). 2 midterms worth 30% each. 1 TA: Aidan MacKenzie. |
| ENGG481 | ENGG 481 Technology and Society | Fall 2025 | 1 instructor (Deanna Burgart), 8 TAs (seminar instructors). Groq cached result has these **swapped** (Burgart in TAs, seminar instructors as instructors) — needs cache clear. pass_conditions: submit all personal reflections + all project components. |
| ENSF300 | ENSF 300 Software Engineering Practices for Data Management | Fall 2025 | Instructor sections should be `["ALL"]` despite specific L01/B01/B02 in timetable. pass_condition: min 50% on project. |
| ENEL353 | ENEL 353 Digital Circuits | Fall 2025 | 3 instructors: L01=Bartley (nbartley), L02=Onen (donen), L03=Norman (norman). Schulich PDF merges name+email making extraction hard. Quiz/Midterm weights swapped by parser (Quiz=15%, Midterm=20% in GT). pass_condition: min 40% on final. Groq cached result assigns all sections to Norman — needs cache clear. |
| ENDG319 | ENDG 319 Probability, Statistics and Machine Learning | Fall 2025 | L01/L02=Kibria (md.kibria), L03=Daniel Kwok (kwokd). 13 TAs including Ahmed Belhaj. Groq cached result puts Kibria/Kwok in `teaching_assistants` and the actual TAs in `instructors` — needs cache clear. |
| ENSF338 | ENSF 338 Practical Data Structures and Algorithms | Winter 2026 | Instructor should be sections `["L01"]`/`["B01"]` (specific, not ALL). 8 explicit lab open dates. `close_date` = day before next lab (relative due dates). Lab 8 close_date = null. |
| ENSF380 | ENSF 380 Object-Oriented Principles for Software Development | Winter 2026 | 2 instructors (Barcomb + Afif Al Mamun), 3 TAs. Groq cached result has Afif with email `"alafif.mamun@ucalgary.ca"` (should be `"afif.mamun@ucalgary.ca"`) and Travis Dow as instructor (should be TA) — needs cache clear. pass_condition: min grade C- on final. |
| ENSF381 | ENSF 381 Full Stack Web Development | Winter 2026 | 1 instructor (Ahmad Abdellatif), 4 TAs. Groq cached result puts Abdellatif in TAs and John Pangas/Hari Kumar as instructors — complete swap, needs cache clear. 48/72-hour tiered late policy. |
| MATH271 | MATH 271 Discrete Mathematics | Winter 2026 | 2 sections: Lecture 01=Balodis (email null/TBA), Lecture 02=Dinh. Quiz dates are "week of [date]" references — must be `date_source: "unknown"` + `date_hint` with `requires_section_selection: true`. Midterm weight reallocates to final if missed. |
| ENCM369 | ENCM 369 Computer Organization | Winter 2026 | Steve Norman (same instructor as ENEL353 L03). Instructor sections should be `["ALL"]` despite specific L01/B01/T01 in timetable. Email in PDF is `"steven.norman@ucalgary.ca"` but GT is `"norman@ucalgary.ca"` (PDF discrepancy). 2 midterms with explicit dates. |

---

## UofC-Specific Context

- Section code prefixes: **B = Lab (bench), L = Lecture, T = Tutorial, S = Seminar**, D = Discussion. These are fixed UofC conventions — the PARSE_PROMPT enforces them.
- Day codes in timetables: **M=Monday, T=Tuesday, W=Wednesday, R=Thursday, F=Friday**. "R" is Thursday, not Friday. "T" is Tuesday, not Thursday. Multi-day codes: MWF, TR, etc. Day codes are distinct from section identifier codes (T01, T02…).
- Alberta statutory holidays apply (not Ontario, not federal-only). Remembrance Day (Nov 11) is observed.
- Spring and Summer have no term break. Winter and Fall each have one week.
- Groq model (test runner only): `llama-3.3-70b-versatile` — do not change without re-running the full test suite.

---

## Known Ambiguities and Edge Cases

### ENEL 353 — Schulich PDF Name+Email Merging

The ENEL353 PDF renders section 4 ("Course Instructors") with name and email merged without space: `"NormnBartleynbartley@ucalgary.ca"`. Gemini must split these correctly; the merged formatting can cause truncated or incorrect email extraction. Denis Onen's info appears in a separate table before section 4, so Gemini must find both instructor tables independently. This is a multi-layered PDF rendering issue that may still require manual correction after parsing.

### ENEL 353 — Swapped Weights (Cached)

Quiz (15%) and Midterm (20%) weights are swapped in the cached Groq result. The GT has the correct values. Needs cache clear and prompt attention.

### ENEL353 / ENDG319 / ENSF380 / ENSF381 / ENGG481 — Instructor/TA Classification in Cache

These five courses have cached Groq results where instructors and TAs are partially or completely swapped:
- **ENGG481**: Deanna Burgart in `teaching_assistants`, 7 seminar instructors (who are TAs per GT) in `instructors`
- **ENSF381**: Ahmad Abdellatif in `teaching_assistants`, John Pangas + Hari Kumar in `instructors`
- **ENDG319**: Kibria and Kwok in `teaching_assistants`; 12 actual TAs in `instructors`

Fix: delete `test/outlines/.cache/<ID>.json` for these courses and re-run `npm test -- --no-cache` to regenerate with improved `PARSE_PROMPT_V2`.

### ENDG319 — Belhaj is a TA

Ahmed Belhaj appears in the ENDG319 TA table. GT correctly lists him as TA. He must not appear in `instructors[]`.

### "ALL" vs Specific Section Codes

LLM inconsistently applies the `["ALL"]` vs `["L01"]` distinction for single-instructor courses:
- ENSF338, ENSF300 (same instructor Maan Khedr): ENSF338 expects specific codes `["L01","B01"]`, ENSF300 expects `["ALL"]` — difference is in how the PDFs describe the mapping
- ENCM369, ENSF380: one instructor for all, expects `["ALL"]` — LLM returns specific codes from timetable
- Rule: `["ALL"]` when the outline does NOT explicitly create per-section instructor mappings; specific codes when it does

### Relative Due Dates (ENSF 338)

8 explicit lab open dates; each report due the day before the next lab:
- Lab 1 due: 2026-02-01, Lab 2 due: 2026-02-08, Lab 3 due: 2026-02-20, Lab 4 due: 2026-03-01
- Lab 5 due: 2026-03-08, Lab 6 due: 2026-03-15, Lab 7 due: 2026-03-22, Lab 8 due: null

**Resolved 2026-12-18**: this was a scorer bug, not a parser bug. `nameSim` dropped numbers, so every "Lab Assignment N" was compared with Lab 1. Fixed in `runner.mjs`. Note that `PARSE_PROMPT_V2` still contains these exact dates as an example; `server/spikes/parse-one.mjs` swaps them out.

### ENSF380 — "Course Coordinator" in Title Area

The ENSF380 PDF has "Course Coordinator (multi-section courses only)" in the page title/header at the top of every page. Gemini must look past this repeated header and find the actual instructor table in section 4 ("Course Instructors"). If Gemini anchors on the title occurrence it will miss the real instructor data.

### MATH271: Quiz Dates as Week References

"During the weeks of January 26, February 9…, in registered lab" is reported as `date_source: "unknown"` with one `date_hint` per quiz. `schedule.ts` turns each hint into a date once the lab section is known.

### Conditional Assessments

Two mutually exclusive options with different deadlines → separate entries for each option, both `requires_student_choice: true`. Both appear on the calendar.

---

## Current Test Status (as of last run)

**Note:** The test runner was never ported to Gemini: it uses Groq (`llama-3.3-70b-versatile`) and `PARSE_PROMPT_V2`, which targets the test schema. Gemini accuracy was checked against the 12 ground truths separately (not committed). Porting the runner to Claude is v4 build Phase 5. Its failures say nothing about the app, which uses Claude.

**Test runner: 0/12 passing.** All 12 courses have at least some failures against `PARSE_PROMPT_V2` ground truths.

| Category | Courses affected | Root cause |
|---|---|---|
| Instructor/TA presence | ENGG481, ENSF381, ENDG319, ENSF380 | Groq cache has instructor/TA roles swapped; needs cache clear |
| Instructor email | ENEL353, ENDG319, ENSF380 | PDF merges name+email; Groq extracts incorrectly |
| Section assignments | ENSF338, ENSF300, ENCM369, ENSF380, ENEL353 | LLM inconsistent on "ALL" vs specific codes |
| Grading components | COMS363, GRST205, ENGG481, ENSF300, MATH271 | LLM misses or collapses components |
| Assessment dates | ENSF338, ENSF381, ENGG481, ENSF300, GRST205 | Relative dates collapsed; date_source wrong |
| ai_policy / late_policy | Most courses | LLM returns null or truncated versions |
| pass_conditions | 7 courses | LLM adds false conditions or misses real ones |

**To improve test runner accuracy**: clear caches for ENGG481, ENSF381, ENDG319, ENEL353, ENSF380 and re-run (`npm test -- --no-cache`) after improving `PARSE_PROMPT_V2`.

---

## Self-Maintenance

After every session where meaningful changes are made — new features, schema updates, new parsing rules, new test cases, or resolved ambiguities — update this file to reflect the current state before the session ends. Do not ask for permission. Just do it.
