# CourseIQ — Developer Reference

## What It Is

CourseIQ is a web app for University of Calgary students. It parses course outline PDFs using the Gemini API (gemini-2.5-flash), extracts assessments, grading components, and section schedules, then renders a semester-wide calendar with computed due dates, a per-course grade calculator with drop-lowest logic, and passing-requirement alerts.

Target user: UofC undergrad managing 4–6 courses per semester.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 18, Vite 5, Tailwind CSS 3 |
| AI / Parsing | Gemini API (`gemini-2.5-flash`), temperature 0, native PDF input (base64 `inline_data`) |
| PDF extraction | `pdfjs-dist` (browser), `pdf-parse` (Node/test runner) |
| Persistence | `localStorage` (courses, API key, semester) + `sessionStorage` (parse cache) |
| Backend | None — fully client-side |

Entry point: `courseiq/src/main.jsx` → `App.jsx`
Dev server: `npm run dev` (Vite, port 5173)

---

## Project Layout

```
courseiq/
  src/
    App.jsx                     — root state, routing, re-resolution on semester change
    components/
      ApiKeySetup.jsx           — first-run API key prompt
      Dashboard.jsx             — course grid + calendar
      SemesterSelector.jsx      — season/year + date pickers
      CourseUpload.jsx          — PDF drop/upload, Gemini call, SectionPicker
      ConfirmationScreen.jsx    — edit parsed data before saving
      FocusedCourseView.jsx     — 3-tab detail view (info, calculator, calendar); Info tab always shows Passing Requirements and Late Policy boxes (even when empty); no "undated components" box
      Calendar.jsx              — month-view calendar with event chips; UnscheduledSection shows Registrar note for Final Exam items and date_hint for other unknown-date items
      CourseCard.jsx            — card on dashboard
      GradeCalculator.jsx       — interactive calculator with drop-lowest
      Settings.jsx              — API key mgmt, dev mode, clear data
    utils/
      gemini.js                 — PARSE_PROMPT + Gemini API call (native PDF) + all utility exports (isDevMode, validateSemesterLabel, semesterMatches, fileToBase64, …)
      groq.js                   — RETIRED shim; re-exports from gemini.js (kept for archive)
      preExtract.js             — RETIRED regex pre-extractor (kept for archive)
      conflictResolution.js     — RETIRED conflict resolution logic (kept for archive)
      pdfExtract.js             — RETIRED pdfjs-dist wrapper for raw text extraction (kept for archive)
      calendarUtils.js          — date math, pattern resolution, event generation
      gradeCalculator.js        — drop-lowest calculation logic
      holidays.js               — Alberta statutory holidays + term break dates
      mockData.js               — MOCK_COURSE for dev mode
    constants/
      colors.js                 — 10 COURSE_COLORS presets
    hooks/
      useLocalStorage.js        — localStorage hook
  test/
    ground_truth.mjs            — 12 course ground truths (new schema)
    runner.mjs                  — test harness (PARSE_PROMPT_V2 + pre-extractor + compare)
    debug_pre.mjs               — scratch debug script (gitignored-worthy, not production)
    outlines/                   — place PDFs here (filename must contain the ID, e.g. ENSF338.pdf)
    outlines/.cache/            — cached Groq parse results per ID (gitignored)
    .last-results.json          — tracks passing IDs for --only-failing (gitignored)
  vite.config.js
  package.json
```

---

## Two Separate Schemas — App vs Test Runner

**Critical distinction**: the app and the test runner use different JSON schemas.

| | App (`gemini.js` → `PARSE_PROMPT`) | Test runner (`runner.mjs` → `PARSE_PROMPT_V2`) |
|---|---|---|
| Sections | Flat array `sections: [{ section, meetingDays, instructor }]` | Nested object `sections: { lectures, labs, tutorials, seminars }` |
| Instructors | Embedded in each section entry | Separate `instructors[]` array with `sections` sub-object |
| TAs | `teachingAssistants: [{ name, email }]` | `teaching_assistants[]` with `sections` sub-object |
| Grading | `gradingComponents[]` (flat, no children) + `assessments[]` (flat) | `grading_components[]` with embedded `children[]` |
| AI policy | Enum: `"prohibited"` / `"permitted_with_restrictions"` / `"not_stated"` | Verbatim text string or null |
| Late policy | `latePenaltyPolicy: ""` | `late_policy: "verbatim text or null"` |
| Pass conditions | `passingRequirements: ["..."]` (strings) | `pass_conditions: [{ assessment_name, condition, value, note }]` |
| Date source | 3 values: explicit / computed_from_pattern / unknown | 4 values: adds `"week_number"` |

The test runner's `adapt()` function detects which schema a cached JSON uses (new = `sections` is an object, old = `sections` is an array) and normalises accordingly.

---

## App Data Schemas (used by `gemini.js`, `calendarUtils.js`, React components)

### Course

```js
{
  id: "uuid-v4",
  courseCode: "CPSC 441",
  courseName: "Computer Networks",
  semester: "Spring",          // "Winter" | "Spring" | "Summer" | "Fall"
  year: 2026,
  deliveryMode: "In-Person",   // "In-Person"|"Online Async"|"Online Sync"|"Hybrid"|""
  color: { bg, light, text, border },

  sections: [
    {
      section: "L01",          // "ALL" only when no section codes exist in the outline
      sectionType: "Lecture",  // "Lecture" | "Lab" | "Tutorial" | "Seminar" — from PDF description
      meetingDays: ["Monday", "Wednesday", "Friday"],  // ALWAYS full English names
      meetingTime: "10:00-10:50",  // ALWAYS full range, never just start time
      instructor: { name, email, office, officeHours }
    }
  ],
  selectedSections: {
    "Lecture": { section: "L01", meetingDays: [...], ... },
    "Lab":     { section: "B01", ... }
  },
  teachingAssistants: [{ name, email }],

  gradingComponents: [
    {
      name: "Assignments",
      weight: 30,
      dropLowest: false,
      unknownTotal: false,
      totalCount: 4,
      countedCount: 4,
      mandatoryMinimum: null,
      mandatoryMinimumNote: ""
    }
  ],
  letterGradeScale: [{ letter: "A+", min: 95, max: 100 }],
  passingRequirements: ["Must score at least 50% on the final exam"],
  latePenaltyPolicy: "...",
  aiPolicy: "prohibited" | "permitted_with_restrictions" | "not_stated",
  assessments: [ /* see Assessment schema below */ ],
  startDate: "2026-05-04",
  endDate: "2026-06-20"
}
```

### Assessment

```js
{
  name: "Assignment 1",
  weight: null,
  type: "assignment" | "exam" | "quiz" | "lab" | "other",
  date_source: "explicit" | "computed_from_pattern" | "unknown",
  needs_semester_start: false,
  requires_section_selection: false,
  conditional: false,

  // explicit:
  open_date: "2026-05-11", open_time: "08:00",
  close_date: "2026-05-25", close_time: "23:59",

  // computed_from_pattern only:
  open_day_of_week: "Monday", close_day_of_week: "Sunday",
  frequency: "weekly" | "biweekly",
  starts_week: 1, totalCount: 10,

  // when date_source = "unknown" and partial date language exists in outline:
  date_hint: "Week of January 26, in registered lab",  // null otherwise

  // set by calendarUtils.resolveAssessmentDates():
  _computed: true,
  dayMismatch: false,
  dayMismatchNote: "2026-05-11 falls on Tuesday — expected Monday",
  awaiting_section: false
}
```

### Semester

```js
{
  season: "Winter", year: 2026,
  firstDayOfClasses: "2026-01-12", lastDayOfClasses: "2026-04-08",
  startOfExams: "2026-04-14", endOfExams: "2026-04-25",
  termBreakStart: "2026-02-17",  // null for Spring/Summer
  termBreakEnd: "2026-02-21"
}
```

---

## Test Runner Schema (used by `ground_truth.mjs` and `PARSE_PROMPT_V2`)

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
    condition: "min_percent" | "min_grade" | "attempt_all" | "submit_all",
    value: 50,   // number for min_percent, letter string for min_grade, null for others
    note: "Must earn 50% on the final exam."
  }],

  late_policy: "verbatim text or null",
  ai_policy: "verbatim text or null"
}
```

---

## Parsing Rules — App Prompt (`PARSE_PROMPT` in `gemini.js`)

The full prompt is the `PARSE_PROMPT` constant in `src/utils/gemini.js`. It targets the **app schema** and is sent to Gemini with the PDF as native `inline_data` (no text extraction step for the AI call). Key rules follow.

### Extraction Principle — Non-Negotiable

Store a value **only when those exact characters appear in the source text**. Store `null` whenever the information is absent, implied, or would require any reasoning.

**FORBIDDEN — the parser must never:**
- Infer a time from context
- Calculate close_time from open_time + duration
- Fill in `23:59` as a default (only if document literally says "11:59 PM" or "23:59")
- Assume a date from surrounding schedule patterns
- Derive anything — extraction only
- Treat "week of [date]" as an explicit date — use `date_source: "unknown"` unless a specific weekday is stated

### Course Name Extraction

Extract only the human-readable title (e.g., "Discrete Mathematics"). Do NOT copy the PDF header format — exclude course code, dashes, section numbers, all-caps. Convert all-caps titles to title case.

### Critical: Relative Due Dates

When due dates are defined as "due the day before the next lab":
- `close_date` for entry N = `open_date` of entry (N+1) minus 1 calendar day — computed independently per entry
- Final entry always gets `close_date: null`
- Only applies when all `open_dates` are explicitly listed

### Date Sources

| `date_source` | Meaning |
|---|---|
| `"explicit"` | At least one concrete date is written |
| `"computed_from_pattern"` | Recurring pattern (every Sunday, weekly labs, etc.) |
| `"unknown"` | Graded item exists but no date and no pattern |

`needs_semester_start: true` only when `date_source = "computed_from_pattern"`.

### UofC Section Code Conventions (enforced in PARSE_PROMPT)

| Prefix | Type | sectionType value |
|---|---|---|
| L (L01, L02…) | Lecture | `"Lecture"` |
| B (B01, B02…) | Lab | `"Lab"` |
| T (T01, T02…) | Tutorial | `"Tutorial"` |
| S (S01, S02…) | Seminar | `"Seminar"` |

The PDF description of a section (e.g. "Lab 01") determines both the section code prefix AND the `sectionType` value. PARSE_PROMPT enforces this explicitly so Gemini never assigns T prefix to a lab.

UofC day codes: `M=Monday, T=Tuesday, W=Wednesday, R=Thursday, F=Friday`. These are DAY CODES in the days column — distinct from section identifier codes like T01/T02.

`sections[].meetingTime` always stores the **full time range** (e.g. `"10:00-10:50"`), not just the start time. The start-time-only rule applies only to the `assessments[]` array's `open_time` field.

### Instructor Mapping (App Prompt)

- `"ALL"` is **only** valid when no lecture section codes appear anywhere in the outline
- If any section codes exist (L01, L02, etc.), create one entry per section — even if same instructor teaches all
- **One entry per section code** — when multiple co-instructors share the same section code, create ONE entry (not one per instructor). No duplicate section codes in `sections[]`.
- TAs are **never** section instructors
- Multi-instructor courses: ALL named instructors must be extracted; none may be omitted

### countedCount Rule

`countedCount = totalCount − droppedCount`. NEVER set `countedCount` to the drop count.
- "4 projects, drop lowest 1" → `totalCount: 4, countedCount: 3`
- "6 quizzes, drop lowest 2" → `totalCount: 6, countedCount: 4`

### date_hint Field

When `date_source: "unknown"` but the outline contains partial date language ("week of January 26", "sometime in February"), copy that language verbatim into `date_hint`. Displayed in the Unscheduled section so the student knows roughly when to expect the item. `null` when no date language exists.

### Pattern vs Explicit Dates

When an outline says "labs due Mondays starting week 2" with no individual dates listed, this is `date_source: "computed_from_pattern"` — NEVER generate explicit dates by calculation. The app handles date generation from the pattern.

### AI Policy (App Prompt — enum)

Exactly one of: `"prohibited"` / `"permitted_with_restrictions"` / `"not_stated"`

### In-Person Session Times (assessments only)

Extract **only the session start time** as `open_time` for assessments. End times are never stored in assessments. For `sections[].meetingTime`, always store the full range.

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

## Calendar & Date Resolution (`calendarUtils.js`)

### Semester Defaults

`getSemesterDefaultSchedule(season, year)` returns pre-filled dates. The UI warns users to verify.

| Season | Approx dates | Term break |
|---|---|---|
| Winter | Jan 12 – Apr 25 | Family Day week (3rd Monday Feb) |
| Spring | May 4 – Jun 20 | None |
| Summer | Jun 29 – Aug 18 | None |
| Fall | Sep 1 – Dec 19 | Remembrance Day week (Nov 11) |

### Pattern Resolution (`resolveAssessmentDates`)

- Starts at `starts_week` (1-indexed from `firstDayOfClasses`)
- Increments by `frequency` (weekly=1, biweekly=2), generates `totalCount` instances
- **Collision check anchored to `open_date`** — the lab's *session* day (not its due date) is what collides with holidays/midterms/term-break; `primaryDate = openDate || closeDate` ensures the correct date is used even when `close_date` is a week later
- **Labs only — skip and reschedule** (count preserved): statutory holidays, inside term break, and days when a midterm-named exam (`type: 'exam'`, `/midterm/i` in name, `date_source: 'explicit'`) is scheduled
- **End-of-classes cap**: generation stops (break, not continue) once `primaryDate > lastDayOfClasses` — labs never spill into the exam period; the `close_date` of the last instance may legitimately fall slightly later (e.g. report due during exam week)
- **`close_day_of_week === open_day_of_week`**: resolved as "due the following [same weekday]" (+7 days), not same day — specifying an identical close day is never "submit during the session" (for that you'd omit `close_day_of_week` and let it fall back to `open_date`)
- Safety cap: `targetCount × 10` iterations

### Day-of-Week Normalization

Accepts full names (`"Monday"`), 3-letter (`"Mon"`), or UofC codes: `M=Monday, T=Tuesday, W=Wednesday, R=Thursday, F=Friday, S=Saturday, U=Sunday`.

### Course Schedule Normalization (`normalizeCourseSchedule`)

Called in `App.jsx` at save time (on confirm). Converts any abbreviated day names in `sections[].meetingDays` and `selectedSections[].meetingDays` to full English names using `_normalizeDayOfWeek` — so `"R"` → `"Thursday"`, `"M"` → `"Monday"`, etc. This is a belt-and-suspenders fix: the PARSE_PROMPT already instructs Gemini to expand abbreviations, but normalization ensures the stored data is always correct regardless of what the parser returned.

### Day Mismatch Validation (`validateExplicitDateDays`)

Checks explicit-date labs/assignments against section's expected day. Sets `dayMismatch: true` + `dayMismatchNote`. Shown as ⚠ warning in calendar.

**dayMismatch cascade** (second pass): when a `close_date_derived` assessment's close date is derived from the next item's open date, and that next item has a day mismatch, the flag cascades. The cascade is **type-scoped** — only propagates from a source assessment of the same type (e.g. lab→lab only). This prevents Final Project (type `assignment`, flagged for opening on non-lecture day) from falsely cascading its mismatch onto a Lab's derived close date.

### Semester Label Validation (`validateSemesterLabel` in `gemini.js`)

Cross-checks parsed semester against earliest assessment date. Corrects mislabeled outlines, sets `_mislabeled: true`. Month → season: Jan–Apr = Winter, May–Jun = Spring, Jul–Aug = Summer, Sep–Dec = Fall.

---

## Grade Calculator (`gradeCalculator.js`)

### `getComponentResult(comp, rawScores)`

- **Unknown-total mode** (`unknownTotal=true`): empty slots not treated as zeros; student adds dynamically
- **Fixed-total mode**: drop-lowest with value-based sort (tiebreak: drop highest index)
- Priority order: all-100 auto-drop → all-filled value-drop → over-filled partial-drop → under-filled accumulate normally

### `calculateCurrentGrade(components, scores)`

Sums weighted component averages; only counts filled weights in denominator.

### `calculateNeeded(components, scores, target)`

Average needed on remaining components. Handles already-achieved, impossible, and all-done states.

---

## Alberta Holidays (`holidays.js`)

`getHolidayList(year)`:
- **Fixed**: New Year's Day (Jan 1), Canada Day (Jul 1), Remembrance Day (Nov 11), Christmas Day (Dec 25)
- **Floating**: Family Day (3rd Monday Feb), Victoria Day (Monday before May 25), Thanksgiving (2nd Monday Oct), Good Friday (Easter − 2; Meeus/Jones/Butcher algorithm)

`getDefaultTermBreak(season, year)`:
- Winter → Family Day week (Mon–Fri)
- Fall → Remembrance Day week (Mon–Fri)
- Spring/Summer → `{ termBreakStart: null, termBreakEnd: null }`

---

## localStorage Keys

| Key | Contents |
|---|---|
| `courseiq_api_key` | Gemini API key (`AIza…`) |
| `courseiq_semester` | Active semester object |
| `courseiq_courses` | Full courses array (all semesters, never trimmed) |
| `courseiq_semester_schedules` | `{ "Winter-2026": {...}, ... }` |
| `courseiq_dev_mode` | `"true"` / `"false"` |

`sessionStorage`: `courseiq_parse_cache__<filename>` — per-file parse cache, cleared on tab close. Cache entries are stored as `{ course }`. On a cache hit the course is replayed directly with no API call.

---

## Upload & Parse Flow (App)

1. User drops PDF
2. Check sessionStorage cache (hit → skip steps 3–4 entirely; use cached result directly)
3. `fileToBase64(file)` → base64
4. `parseCourseOutline(pdfBase64, apiKey)` → Gemini (native PDF, base64 `inline_data`) → JSON
5. `validateSemesterLabel(parsed)` → correct mislabeled semester
6. `semesterMatches(parsed, selectedSemester)` → warn if mismatch
7. `setCache(fileName, course)` → cache the result
8. Multi-section course → SectionPicker modal
9. ConfirmationScreen → user reviews/edits
10. On confirm: assign UUID, assign color from COURSE_COLORS (cycles at 10), `normalizeCourseSchedule()`, `resolveAssessmentDates()`, `validateExplicitDateDays()`, save to localStorage

Rate-limit handling: parses Gemini error `retryDelay` field and auto-retries. Daily quota (TPD) errors thrown immediately — no retry.

Dev mode: returns `structuredClone(MOCK_COURSE)` immediately. Toggle in Settings. DEV badge bottom-right.

sessionStorage cache format: `{ course }` — simple wrapper, cleared on tab close.

---

## Retired Files (kept for archive / design history)

| File | Reason retired |
|---|---|
| `src/utils/preExtract.js` | Regex cross-check built for Groq; redundant with Gemini's accuracy |
| `src/utils/conflictResolution.js` | Conflict resolution between LLM output and pre-extractor |
| `src/utils/pdfExtract.js` | Raw PDF text extraction (pdfjs-dist); only needed for pre-extractor |
| `src/utils/groq.js` | Backward-compat shim that re-exported from gemini.js |

These files are intentionally not deleted — they document the design evolution from the original Groq + regex cross-check pipeline to the current Gemini-direct approach. The app no longer imports any of them.

---

## Test Suite

### Running

```bash
# API key — set one of:
#   GROQ_API_KEY env var
#   courseiq/.env.test  containing:  GROQ_API_KEY=gsk_...

npm test                        # run all tests once
npm test -- --no-cache          # bypass cache, force fresh API calls
npm test -- --only-failing      # skip tests that passed on the last run
npm run test:watch              # re-run on every save inside src/utils/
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

Checks in order: course_code, course_name, semester, section schedule (meeting_days, meeting_time, carries_attendance), instructors (presence, email, section assignments), TAs (presence, email), grading_components (weight, counting_system, counts, points_cap), children (date_source, explicit dates, pattern fields, week_number fields, modality, in_class, requires_*, weight_percent, date_hint), grade_scale (min/max within 0.5%), pass_conditions (condition type + value), ai_policy (fuzzy match, 70% word overlap), late_policy (fuzzy match, 70% word overlap).

Non-critical fields (phone, office, office_hours, weight_reallocation, date_hint) are **warnings** not failures.

Name similarity: Jaccard on word sets (words > 2 chars), threshold ≥ 0.3.

---

## The 12 Ground Truth Outlines

| ID | Course | Semester | Key notes |
|---|---|---|---|
| PHYS365 | PHYS 365 Acoustics, Optics and Modern Physics | Spring 2026 | Single instructor, no TAs. Lab component uses `drop_lowest_x` (5 total, 4 counted). `carries_attendance: false` on all lab sections. |
| COMS363 | COMS 363 Professional and Technical Communication | Summer 2026 | Fully async online — no scheduled lectures. Individual quiz weights (10/20/10%). AI permitted with restrictions. pass_condition: must submit Group Final Report. |
| GRST205 | GRST 205 Introduction to Greece and Rome | Spring 2026 | Web-based lecture. AI Debate has `requires_student_choice: true` (2 options). 2 midterms worth 30% each. 1 TA: Aidan MacKenzie. |
| ENGG481 | ENGG 481 Technology and Society | Fall 2025 | 1 instructor (Deanna Burgart), 8 TAs (seminar instructors). Groq cached result has these **swapped** (Burgart in TAs, seminar instructors as instructors) — needs cache clear. pass_conditions: submit all personal reflections + all project components. |
| ENSF300 | ENSF 300 Software Engineering Practices for Data Management | Fall 2025 | Instructor sections should be `["ALL"]` despite specific L01/B01/B02 in timetable. pass_condition: min 50% on project. |
| ENEL353 | ENEL 353 Digital Circuits | Fall 2025 | 3 instructors: L01=Bartley (nbartley), L02=Onen (donen), L03=Norman (norman). Schulich PDF merges name+email making extraction hard. Quiz/Midterm weights swapped by parser (Quiz=15%, Midterm=20% in GT). pass_condition: min 40% on final. Groq cached result assigns all sections to Norman — needs cache clear. |
| ENDG319 | ENDG 319 Probability, Statistics and Machine Learning | Fall 2025 | L01/L02=Kibria (md.kibria), L03=Daniel Kwok (kwokd). 13 TAs including Ahmed Belhaj. Groq cached result puts Kibria/Kwok in `teaching_assistants` and the actual TAs in `instructors` — needs cache clear. |
| ENSF338 | ENSF 338 Practical Data Structures and Algorithms | Winter 2026 | Instructor should be sections `["L01"]`/`["B01"]` (specific, not ALL). 8 explicit lab open dates. `close_date` = day before next lab (relative due dates). Lab 8 close_date = null. Parser still returns same date for all entries (open issue). |
| ENSF380 | ENSF 380 Object-Oriented Principles for Software Development | Winter 2026 | 2 instructors (Barcomb + Afif Al Mamun), 3 TAs. Groq cached result has Afif with email `"alafif.mamun@ucalgary.ca"` (should be `"afif.mamun@ucalgary.ca"`) and Travis Dow as instructor (should be TA) — needs cache clear. pass_condition: min grade C- on final. |
| ENSF381 | ENSF 381 Full Stack Web Development | Winter 2026 | 1 instructor (Ahmad Abdellatif), 4 TAs. Groq cached result puts Abdellatif in TAs and John Pangas/Hari Kumar as instructors — complete swap, needs cache clear. 48/72-hour tiered late policy. |
| MATH271 | MATH 271 Discrete Mathematics | Winter 2026 | 2 sections: Lecture 01=Balodis (email null/TBA), Lecture 02=Dinh. Quiz dates are "week of [date]" references — must be `computed_from_pattern` with `requires_section_selection: true`. Midterm weight reallocates to final if missed. |
| ENCM369 | ENCM 369 Computer Organization | Winter 2026 | Steve Norman (same instructor as ENEL353 L03). Instructor sections should be `["ALL"]` despite specific L01/B01/T01 in timetable. Email in PDF is `"steven.norman@ucalgary.ca"` but GT is `"norman@ucalgary.ca"` (PDF discrepancy). 2 midterms with explicit dates. |

---

## UofC-Specific Context

- Semester dates are approximate — UofC adjusts each year. App prefills defaults; users must verify.
- Section code prefixes: **B = Lab (bench), L = Lecture, T = Tutorial, S = Seminar**, D = Discussion. These are fixed UofC conventions — the PARSE_PROMPT enforces them.
- Day codes in timetables: **M=Monday, T=Tuesday, W=Wednesday, R=Thursday, F=Friday**. "R" is Thursday, not Friday. "T" is Tuesday, not Thursday. Multi-day codes: MWF, TR, etc. Day codes are distinct from section identifier codes (T01, T02…).
- SectionPicker deduplicates sections by section code — if Gemini creates two entries with the same code (e.g. two LEC 01 for co-instructors), only the first is shown. `getSectionGroupType` checks `sectionType` field first, falls back to code-prefix detection.
- Alberta statutory holidays apply (not Ontario, not federal-only). Remembrance Day (Nov 11) is observed.
- Spring and Summer have no term break. Winter and Fall each have one week.
- Gemini model (app): `gemini-2.5-flash`, temperature 0, native PDF input (base64 `inline_data`).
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

### Unknown Assessment Totals

"Lowest 4 dropped" with no total count → `unknownTotal: true`, `totalCount: 4` (drop count), `countedCount: 0`. Do not infer a total.

### Section-Dependent Lab Days

When lab sections meet on different days: `open_day_of_week` and `close_day_of_week` must both be `null`. Day resolves at runtime from `selectedSections`. Without a section choice, assessments show `awaiting_section: true` in the Unscheduled section.

### Relative Due Dates (ENSF 338)

8 explicit lab open dates; each report due the day before the next lab:
- Lab 1 due: 2026-02-01, Lab 2 due: 2026-02-08, Lab 3 due: 2026-02-20, Lab 4 due: 2026-03-01
- Lab 5 due: 2026-03-08, Lab 6 due: 2026-03-15, Lab 7 due: 2026-03-22, Lab 8 due: null

**Open issue**: parser currently returns 2026-02-01 for all close_dates (same date, not independently computed). `PARSE_PROMPT_V2` has a concrete example for this pattern but the model still collapses to one date.

### ENSF380 — "Course Coordinator" in Title Area

The ENSF380 PDF has "Course Coordinator (multi-section courses only)" in the page title/header at the top of every page. Gemini must look past this repeated header and find the actual instructor table in section 4 ("Course Instructors"). If Gemini anchors on the title occurrence it will miss the real instructor data.

### MATH271 — Quiz Dates as Week References

Quizzes are described as "during the weeks of January 26, February 9, March 27, and April 6, in registered lab" — these are week ranges, not explicit dates. Must use `date_source: "unknown"`, all date fields null, `date_hint: "Week of January 26, in registered lab"` (one entry per quiz, each with its own hint). The `date_hint` is displayed in the Unscheduled section so the student knows roughly when to expect each quiz.

MATH 271 lab sections use T01/T02 codes in the UofC timetable but the PDF calls them "Labs" — Gemini should return `sectionType: "Lab"` with B01/B02 section codes per UofC conventions. The SectionPicker uses `sectionType` to group them correctly under "Lab".

### Conditional Assessments

Two mutually exclusive options with different deadlines → separate entries for each option, both `requires_student_choice: true`. Both appear on the calendar.

### DST / Timezone

All dates are YYYY-MM-DD strings. When constructing `Date` objects internally, use `"T12:00:00"` suffix to avoid DST shifting dates backward.

### Semester Label Mislabeling

LLM occasionally mislabels a Spring outline as "Summer." `validateSemesterLabel()` detects and corrects this. `_mislabeled: true` and `_originalSemesterLabel` are set for UI warnings but not persisted.

### Color Cycling

10 presets in `COURSE_COLORS`. Assignment is sequential; wraps at index 10. No user color control.

---

## Current Test Status (as of last run)

**Note:** The test runner uses Groq (`llama-3.3-70b-versatile`) and `PARSE_PROMPT_V2`, which targets the test schema. The live app uses Gemini (`gemini-2.5-flash`) and `PARSE_PROMPT`, which targets the app schema. These are separate pipelines — test runner failures do not directly reflect app accuracy.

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
