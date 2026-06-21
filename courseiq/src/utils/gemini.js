import { MOCK_COURSE } from './mockData.js'

export function isDevMode() {
  try { return localStorage.getItem('courseiq_dev_mode') === 'true' } catch { return false }
}

export function setDevMode(val) {
  try { localStorage.setItem('courseiq_dev_mode', val ? 'true' : 'false') } catch {}
}

export function semesterMatches(parsed, selected) {
  if (!selected) return true
  const sameSeason = parsed.semester?.toLowerCase() === selected.season?.toLowerCase()
  const sameYear = Number(parsed.year) === Number(selected.year)
  return sameSeason && sameYear
}

// UofC date-range definitions (month is 0-based)
const SEMESTER_RANGES = [
  { season: 'Winter', test: m => m <= 3 },
  { season: 'Spring', test: m => m === 4 || m === 5 },
  { season: 'Summer', test: m => m === 6 || m === 7 },
  { season: 'Fall',   test: m => m >= 8 },
]

export function deriveSemesterFromDate(dateStr) {
  if (!dateStr) return null
  const d = new Date(dateStr + 'T12:00:00')
  if (isNaN(d.getTime())) return null
  const m = d.getMonth()
  return SEMESTER_RANGES.find(r => r.test(m))?.season ?? null
}

export function validateSemesterLabel(parsed) {
  const earliestAssessment = [...(parsed.assessments || [])]
    .filter(a => a.close_date)
    .sort((a, b) => a.close_date.localeCompare(b.close_date))[0]?.close_date
  const earliestEvent = [...(parsed.events || [])]
    .filter(e => e.date)
    .sort((a, b) => a.date.localeCompare(b.date))[0]?.date
  const anchor = parsed.startDate || earliestAssessment || earliestEvent

  const derived = deriveSemesterFromDate(anchor)
  if (!derived) return { ...parsed, _mislabeled: false }

  const mislabeled = derived !== parsed.semester
  return {
    ...parsed,
    semester: derived,
    _mislabeled: mislabeled,
    _originalSemesterLabel: mislabeled ? parsed.semester : undefined,
  }
}

export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result.split(',')[1])
    reader.onerror = () => reject(new Error(`Failed to read file: ${file.name}`))
    reader.readAsDataURL(file)
  })
}

const PARSE_PROMPT = `You are a university course outline parser. Extract all information from the attached course outline PDF and return it as a strict JSON object with EXACTLY this structure. Return ONLY the JSON — no text before or after it.

{
  "courseName": "...", "courseCode": "CPSC 441", "semester": "Winter", "year": 2026,
  "deliveryMode": "In-Person", "teachingAssistants": [],
  "sections": [{ "section": "L01", "sectionType": "Lecture", "meetingDays": ["Monday","Wednesday"], "meetingTime": "10:00-10:50",
    "instructor": { "name": "...", "email": "...", "office": "", "officeHours": "" } }],
  "gradingComponents": [
    { "name": "Assignments", "weight": 20, "dropLowest": true, "unknownTotal": false,
      "totalCount": 5, "countedCount": 4, "mandatoryMinimum": null, "mandatoryMinimumNote": "",
      "pointsMax": null, "pointsAvailable": null },
    { "name": "Final Exam", "weight": 35, "dropLowest": false, "unknownTotal": false,
      "totalCount": 1, "countedCount": 1, "mandatoryMinimum": 50, "mandatoryMinimumNote": "",
      "pointsMax": null, "pointsAvailable": null }
  ],
  "letterGradeScale": [{ "letter": "A+", "min": 95, "max": 100 }],
  "passingRequirements": [], "latePenaltyPolicy": "", "aiPolicy": "not_stated",
  "assessments": [
    { "name": "Midterm", "weight": null, "type": "exam", "date_source": "explicit",
      "needs_semester_start": false, "requires_section_selection": false, "conditional": false,
      "in_class": true,
      "open_date": "2026-02-10", "open_date_qualifier": null,
      "open_time": "08:00", "close_date": null, "close_date_derived": false, "close_time": null },
    { "name": "Lab Report", "weight": null, "type": "lab", "date_source": "computed_from_pattern",
      "needs_semester_start": true, "requires_section_selection": false, "conditional": false,
      "open_date": null, "open_date_qualifier": null,
      "open_time": null, "close_date": null, "close_date_derived": false, "close_time": "23:59",
      "open_day_of_week": null, "close_day_of_week": "Sunday", "frequency": "weekly",
      "starts_week": 2, "totalCount": 10 },
    { "name": "Final Exam", "weight": null, "type": "exam", "date_source": "unknown",
      "needs_semester_start": false, "requires_section_selection": false, "conditional": false,
      "open_date": null, "open_date_qualifier": null,
      "open_time": null, "close_date": null, "close_date_derived": false, "close_time": null,
      "date_hint": null }
  ],
  "startDate": "2026-01-12", "endDate": "2026-04-25"
}

General Rules:
- courseName: extract only the human-readable course title (e.g. "Discrete Mathematics").
  Do NOT copy the PDF header format — exclude the course code, dashes, section numbers,
  and all-caps formatting. If the title appears in all-caps, convert it to title case.
- "semester" must be exactly one of: Winter, Spring, Summer, Fall
- All dates must be in YYYY-MM-DD format. Times must be in HH:MM (24-hour) format.
- CRITICAL: All dates must be consistent with the semester and year:
  - Winter 2026 → January–April 2026
  - Spring 2026 → May–June 2026
  - Summer 2026 → July–August 2026
  - Fall 2026 → September–December 2026
  If a date appears inconsistent with the semester, skip it or correct it based on context.
- weight values in gradingComponents (as integers) should sum to approximately 100
- If information is not found: use empty string for strings, 0 for numbers, [] for arrays, null for nullable fields
- For gradingComponents with multiple submissions (e.g. "5 assignments, drop lowest 1"): set totalCount=5, countedCount=4, dropLowest=true, unknownTotal=false
  CRITICAL: countedCount = totalCount − (number dropped). NEVER set countedCount to the number dropped.
  Examples: "4 projects, drop lowest 1" → totalCount:4, countedCount:3 (NOT 1)
            "6 quizzes, drop lowest 2" → totalCount:6, countedCount:4 (NOT 2)
- POINTS-CAP COMPONENTS: when a component awards raw points per item and caps the total earned
  (e.g. "earn up to 10 of 14 available points; some labs worth 1 pt, some worth 2 pts"):
    pointsMax: 10          (maximum points counted toward the grade)
    pointsAvailable: 14   (total points across all instances)
    totalCount: 12         (NUMBER OF ITEMS — not the total points. Count the sessions/activities,
                            not the points. E.g. 10 group labs + 2 individual activities = 12 items,
                            even though they add up to 14 points. totalCount = items, pointsAvailable = points.)
    dropLowest: false, unknownTotal: false
  Each assessment entry for this component must include points_value: 1 or 2.
  Set pointsMax: null and pointsAvailable: null for all other components.
- If the outline explicitly states individual weights for each instance of a grouped assessment
  (e.g. "Quiz 1 (10%), Quiz 2 (20%), Quiz 3 (10%)"), create one gradingComponent entry per
  instance with its own weight. Do NOT collapse them into a single component. Only collapse
  into one component when all instances share the same weight or no individual weights are stated.
- aiPolicy: scan for an academic integrity / AI / ChatGPT / generative AI section and set exactly one of:
    "prohibited"                 → AI tools are explicitly forbidden for any graded work
    "permitted_with_restrictions" → AI is allowed but only with stated conditions (citation required, limited scope, etc.)
    "not_stated"                 → No AI policy is mentioned anywhere in the outline
- For gradingComponents where the total count is unknown (e.g. "in-class quizzes — lowest 4 dropped" with no stated total):
  set unknownTotal=true, dropLowest=true, totalCount=4 (= the drop count), countedCount=0
  The badge will display "Lowest 4 dropped" and the student adds entries as the semester progresses.
- mandatoryMinimum is a number (e.g. 50 means "must score at least 50%") or null
- passingRequirements: list all special passing conditions (e.g. "Must score at least 50% on the final exam to pass the course")
- deliveryMode: one of "In-Person", "Online Async", "Online Sync", "Hybrid"; empty string if not specified
- latePenaltyPolicy: extract verbatim the full late submission / late penalty description; empty string if none stated
- sections[].meetingTime: store the FULL time range as written (e.g. "10:00-10:50", "08:00-09:15"). Never truncate to just the start time. The start-time-only rule applies only to the assessments[] array, not to sections[].
- sections[].instructor.office: only store a physical room/building (e.g. "MS 680", "ST 147"). If listed as online, Teams, Zoom, email, or virtual — store empty string.
- sections[].instructor: the course instructor for that section. Teaching Assistants are NEVER
  section instructors — exclude them from sections[] entirely. A person is a TA if they appear
  under a "Teaching Assistants", "TAs", or "TA Information" heading anywhere in the outline.
  If a TA's name also appears in the timetable or instructor table, ignore it — they still must
  not appear in sections[].instructor.
- MULTI-INSTRUCTOR COURSES: when the outline names more than one course instructor (e.g. two
  people under a "Course Instructors" or "Course Contact" heading), you MUST include ALL of them.
  Do not omit any named instructor. Each lecture section gets its own entry; if section codes
  are not listed, create one entry per instructor using section: "ALL".
  CRITICAL — ONE ENTRY PER SECTION CODE: never create two sections[] entries with the same
  section code. If two or more instructors share the same section code (e.g. both teach LEC 01
  or both are listed for "All" sections), create ONE entry and place the primary instructor in
  the instructor field. Any additional instructors go in coInstructors: [] on that same entry.
  coInstructors follows the same shape as instructor: { name, email, office, officeHours }.
  Example: two instructors Barcomb and Afif both teaching ALL sections →
    { "section": "ALL", "instructor": { "name": "Ann Barcomb", ... },
      "coInstructors": [{ "name": "Md Afif Al Mamun", "email": "afif.mamun@ucalgary.ca", ... }] }
  Set coInstructors: [] when there is only one instructor for the section.
- teachingAssistants: list EVERY person named under any "Teaching Assistants", "TAs",
  "TA Information", "Lab Instructors", "Seminar Instructors", or "Graduate Teaching Assistants"
  heading. Do NOT omit TAs even if the list is long. If a name appears in a TA table, it belongs
  in teachingAssistants[] regardless of whether it also appears elsewhere in the document.
- UNIVERSITY OF CALGARY SECTION CODE CONVENTIONS (always apply these):
    L prefix (L01, L02…) → Lecture   → sectionType: "Lecture"
    B prefix (B01, B02…) → Lab       → sectionType: "Lab"
    T prefix (T01, T02…) → Tutorial  → sectionType: "Tutorial"
    S prefix (S01, S02…) → Seminar   → sectionType: "Seminar"
  These are fixed UofC conventions — never assign a B prefix to a tutorial or a T prefix to a lab.
  If the PDF describes sections as "Lab 01 / Lab 02" they MUST get section codes B01 / B02.
  If the PDF describes sections as "Tutorial 01 / Tutorial 02" they MUST get T01 / T02.
- sections[].sectionType: set based on the section code prefix using the UofC conventions above.
  "Lecture" for L-prefix, "Lab" for B-prefix, "Tutorial" for T-prefix, "Seminar" for S-prefix.
- SECTION COMPLETENESS — include ALL section types from the timetable in the sections[] array:
    Lectures (L01, L02 …), Labs (B01, B02 …), Tutorials (T01, T02 …), Seminars (S01, S02 …).
    If a lab or tutorial section has no named instructor, use empty strings for all instructor fields.
    Example: { "section": "B01", "meetingDays": ["Tuesday"], "meetingTime": "14:00",
               "instructor": { "name": "", "email": "", "office": "", "officeHours": "" } }
    Do NOT omit lab/tutorial sections just because they share the same TA or have no distinct instructor.
- INSTRUCTOR-TO-SECTION MAPPING (governs how instructors are assigned within sections[]):
    If one instructor teaches ALL lecture sections (or the outline lists no lecture section codes): create ONE lecture entry with section: "ALL".
    If the outline explicitly maps different instructors to different lecture sections: create one entry per lecture section.
    If the same instructor teaches multiple lecture sections: still create one entry per section (do not collapse).
    The "ALL" value is ONLY valid for lectures when the outline contains no lecture section codes whatsoever.
    If the outline lists any lecture section codes (L01, L02, L03, etc.), always create one entry per
    lecture section with the correct code — even if the same instructor teaches all sections.
    Never return "ALL" when lecture section codes are present anywhere in the document.
- Assessment names must be exactly identical across open and close entries for the same item. Never add "Opens" or "Due" to the name — the display layer handles those labels.
- ASSESSMENT NAMING — always derive names from the grading component table (Section 7 / Final Grade
  Determination or equivalent), NOT from the detailed description text.
  The component table name is the family name. Simplify and title-case it, then:

  RULE A — computed_from_pattern with totalCount > 1 (recurring, app numbers instances):
    Use the BASE NAME WITHOUT any number. The app appends "1", "2", "3"… automatically.
    CORRECT:   name: "Lab Exercise",   totalCount: 10  → app produces "Lab Exercise 1"…"Lab Exercise 10"
    INCORRECT: name: "Lab Exercise 1", totalCount: 10  → app produces "Lab Exercise 1 1"…"Lab Exercise 1 10"
    Examples:
      Component "Lab exercises" (all same point value, weekly) → name: "Lab Exercise", totalCount: N
      Component "Quizzes" (weekly, no individual dates)        → name: "Quiz",          totalCount: N
      Component "Assignments" (weekly, no individual dates)    → name: "Assignment",    totalCount: N

  RULE B — totalCount: 1 (single occurrence, explicitly numbered):
    Use the NUMBERED name because each item is a distinct, individually identifiable submission.
    Examples:
      Three group project submissions due weeks 4, 5, 7:
        { name: "Group Project 1", starts_week: 4, totalCount: 1 }
        { name: "Group Project 2", starts_week: 5, totalCount: 1 }
        { name: "Group Project 3", starts_week: 7, totalCount: 1 }
      Ten lab sessions on known individual weeks with different point values:
        { name: "Lab Exercise 1",  starts_week: 2,  totalCount: 1, points_value: 1 }
        { name: "Lab Exercise 2",  starts_week: 3,  totalCount: 1, points_value: 1 }
        { name: "Lab Exercise 3",  starts_week: 4,  totalCount: 1, points_value: 2 }
        … (one entry per week, totalCount always 1)
      Component "Summative project" (one item) → name: "Summative Project", totalCount: 1
      Component "Final exam"                   → name: "Final Exam",        totalCount: 1

  CHOOSE Rule A when: the assessment recurs with identical structure and the same point value every week.
  CHOOSE Rule B when: individual weeks are explicitly listed, OR point values differ between instances,
                      OR each instance has a distinct identity (Group Project 1 vs 2 vs 3).
  If the detailed description uses different names (e.g. "Group Lab", "Individual Activity"), IGNORE
  those in favour of the component table name.

ASSESSMENTS RULES — the only source of truth is what is literally written in the source document:

EXTRACTION PRINCIPLE (apply to every field, no exceptions):
  store a value  → only when those exact characters appear in the source text
  store null     → whenever the information is absent, implied, or would require any reasoning

FORBIDDEN — never do any of the following:
  - Infer a time from context ("office hours end at 5pm, so the quiz probably closes then")
  - Calculate a close time from an open time plus a duration ("opens 8am, 48-hour window → closes 8am two days later")
  - Fill in common defaults: null is correct, 23:59 is not unless the document says "11:59 PM"
  - Assume a date from surrounding schedule patterns
  - Derive anything — extraction only
  - "Week of [date]" or "weeks of [date]" phrases describe a time window, not a specific day.
    NEVER store the referenced date as open_date or close_date.
    If no specific day is stated, use date_source: "unknown" with all date fields null.
    If a specific weekday is implied by context (e.g. lab always on Thursdays), use
    date_source: "computed_from_pattern" with close_day_of_week set accordingly.
    The date in "week of [date]" must NEVER appear in any date field.
  - Generate or calculate specific dates from a recurring pattern. When the outline says
    "labs due Mondays starting week 2" or "due every Friday", use date_source:
    "computed_from_pattern" — NEVER compute and list individual explicit dates yourself.
    Example: "labs due Mondays starting week 2" →
      date_source: "computed_from_pattern", open_day_of_week: "Monday",
      needs_semester_start: true, starts_week: 2
    NOT: date_source: "explicit" with a list of fabricated Monday dates.

FIELD-BY-FIELD RULES:
  open_date  → the date written as available/open/starts; null if the document does not state one
  open_date_qualifier → null in all normal cases.
    Set to "upper_bound" ONLY when the open date is described as a ceiling rather than a confirmed date:
    language like "no later than X", "will be announced by X", "available by X", "posted by X",
    "at most by X". Store the bounding date as open_date AND set open_date_qualifier: "upper_bound".
    Do NOT use date_source: "unknown" for these — the date is present, just bounded.
    Example: "will be posted no later than March 9" → open_date: "2026-03-09", open_date_qualifier: "upper_bound"
  open_time  → for IN-PERSON timed assessments (exam, quiz, lab session) extract only the SESSION
               START time. "8:00–9:10 AM" → open_time: "08:00". NEVER store the end/finish time
               of a session — it is duration information, not a scheduling field. For online
               submissions, open_time is when the item becomes available.
  close_date → the date written as due/closes/deadline; null if not literally present
  close_time → the submission deadline time; null if not literally present.
               EXCEPTION: when the outline explicitly states assessments are "due at the end of
               the scheduled lab time" or "due at the end of the lab session", set close_time
               to the lab section's end time from the timetable (e.g., lab runs 11:00-12:50
               → close_time: "12:50"). This is a literal connection, not inference.
               In all other cases, never derive close_time from a session end time.
  weight       → per-item weight if explicitly stated for this item; null otherwise
  type         → one of: assignment, exam, quiz, lab, other
  points_value → raw point value of this specific instance for points-cap components (e.g. 1 or 2).
                 null for all other assessments.
  in_class   → true ONLY when the assessment is entirely contained within the class/lab/tutorial
               session with NO separate submission window — e.g. "in-class quiz", "in-lecture
               participation". The student does everything during the session; there is no deadline
               after the session ends.
               false for labs where students work during the session but submit later (e.g.
               "submit by 11:55 PM on the same day", "report due next Friday"), and for any
               take-home or online submission.
               When in_class is true: store only open_date (the day it occurs) and open_time.
               Set close_date: null — there is no submission deadline.
               When in_class is false for a lab: store open_date + open_time (session start)
               AND close_date + close_time (submission deadline) — they may be the same day or days apart.

DATE SOURCE RULES:
  date_source = "explicit"               → at least one concrete YYYY-MM-DD date is written in the document for this item
  date_source = "computed_from_pattern"  → document gives a recurring pattern (e.g. "due every Sunday", "opens Monday closes Friday each week")
  date_source = "unknown"                → graded item exists but no date and no pattern is found

  needs_semester_start:
    true  → only when date_source is "computed_from_pattern" (dates require knowing semester start)
    false → all other cases

  date_hint:
    When date_source is "unknown" but the outline contains partial date language (e.g. "week of
    January 26", "during the week of March 9", "sometime in February"), copy that language
    verbatim into date_hint so the student knows roughly when to expect it.
    Set date_hint: null when no date language exists at all for this item.
    The hint is purely informational — never use it to populate open_date or close_date.
    Example: quiz described as "during the week of January 26, in registered lab"
      → date_source: "unknown", open_date: null, close_date: null,
        date_hint: "Week of January 26, in registered lab"

  first_occurrence_date:
    Use when a recurring pattern assessment has an explicitly stated first session date
    (e.g. "The first lab session is scheduled for January 23, 2026").
    Store that date as first_occurrence_date: "2026-01-23".
    The app will use it to anchor the pattern without asking the student.
    Only set this when the FIRST occurrence date is literally written — not when
    only the week number is mentioned. Set null otherwise.
    When first_occurrence_date is set, still use date_source: "computed_from_pattern"
    and needs_semester_start: true — the rest of the pattern still needs the semester start.
    Example: "Labs are weekly on Fridays. The first lab is January 23, 2026."
      → date_source: "computed_from_pattern", needs_semester_start: true,
        open_day_of_week: "Friday", first_occurrence_date: "2026-01-23"

  week_anchor_date:
    Use ONLY when the outline says "week of [specific date]" and the assessment happens during
    a registered lab/tutorial section (so the exact day depends on the student's section choice).
    Store the referenced calendar date as week_anchor_date in YYYY-MM-DD format.
    The app will compute the exact date by finding that day-of-week within the anchor week.
    Set week_anchor_date: null in all other cases — including when date_source is "explicit"
    or when a specific weekday is already known.
    CRITICAL: when week_anchor_date is set, ALWAYS also set:
      - date_source: "unknown"
      - requires_section_selection: true
      - open_date: null, close_date: null
      - in_class: true (these happen during the session)
    Create ONE assessment entry per quiz occurrence — never collapse multiple weeks into one entry.
    Example: quizzes "during the weeks of January 26, February 9, March 27, April 6, in registered lab"
      → 4 separate entries:
        { "name": "Quiz 1", "date_source": "unknown", "requires_section_selection": true,
          "in_class": true, "week_anchor_date": "2026-01-26",
          "date_hint": "Week of January 26, in registered lab", "open_date": null, "close_date": null }
        { "name": "Quiz 2", "date_source": "unknown", "requires_section_selection": true,
          "in_class": true, "week_anchor_date": "2026-02-09",
          "date_hint": "Week of February 9, in registered lab", "open_date": null, "close_date": null }
        { "name": "Quiz 3", "date_source": "unknown", "requires_section_selection": true,
          "in_class": true, "week_anchor_date": "2026-03-27",
          "date_hint": "Week of March 27, in registered lab", "open_date": null, "close_date": null }
        { "name": "Quiz 4", "date_source": "unknown", "requires_section_selection": true,
          "in_class": true, "week_anchor_date": "2026-04-06",
          "date_hint": "Week of April 6, in registered lab", "open_date": null, "close_date": null }

WEEK-NUMBER SINGLE EVENTS — when a one-time lab/activity is referenced by semester week number
  (e.g. "individual activity week 9", "due in week 13") with no specific calendar date written:
  Use date_source: "computed_from_pattern" with:
    starts_week: [the week number]    starts_week_explicit: true
    totalCount: 1                      requires_section_selection: true
    open_day_of_week: null            (resolved from lab section at runtime)
  For the close side, two sub-cases:
    a) Same-day submission (default lab rule — "due at end of lab time"):
         close_day_of_week: null   (same day as session)
         close_time: null          (derived from section end time at runtime)
    b) Different-day submission (explicit exception stated in outline):
         close_day_of_week: "[day of week]"   close_time: "[HH:MM]"
         Example: "except the week 9 individual activity" with all-other-assessments rule of
         18:00 Thursdays → close_day_of_week: "Thursday", close_time: "18:00"
  These are in_class: true (activity takes place during the lab session).

EXPLICIT DATE LISTS — when the outline enumerates specific dates for each instance of a recurring assessment:
  Create ONE assessment entry per instance, all with date_source: "explicit" and their own open_date.
  Do NOT collapse these into a single computed_from_pattern entry.
  Use the name exactly as it appears in the outline for each instance (e.g. "Lab Assignment 1", "Lab Assignment 2").
  Only fall back to sequential generic names ("Lab 1", "Lab 2") if the outline gives no per-instance names at all.
  Trigger: a sentence or table listing individual dates such as
    "Lab sessions on Jan 26, Feb 2, Feb 9, Feb 21..."
    "Assignment due dates: 1/26, 2/2, 2/9..."

RELATIVE DUE DATES — the only exception to the no-reasoning rule:
  When due dates are defined relative to the next entry in a sequence (e.g. "due the day before the
  next lab", "solution must be submitted before the following session"), compute:
    close_date = next_open_date − 1 calendar day   for every entry except the last
    close_date = null for the FINAL entry — there is no next entry to reference, and assuming
                 a deadline would violate the no-reasoning rule. The student must verify on D2L.
  EXCEPTION: if the document explicitly states a due date for the last entry (e.g. "last assignment
  due Apr 9"), use that date. Only store null when no explicit date is given for the last entry.
  All open_dates must be explicitly listed in the document for this rule to apply.
  CRITICAL: Apply this computation independently for EACH entry in the sequence.
  close_date for entry N = open_date of entry (N+1) minus 1 calendar day.
  Every entry gets its OWN close_date — do not copy the same close_date across entries.
  MARKER: Set close_date_derived: true on EVERY entry in a relative-due-date sequence — including
  the final null entry. This tells the app that close_date was computed (or is pending), not
  literally written. Set close_date_derived: false on all other assessments.
  Example with 3 items opening Jan 26, Feb 2, Feb 9:
    Entry 1 close_date: 2026-02-01  (Feb 2 minus 1 day)
    Entry 2 close_date: 2026-02-08  (Feb 9 minus 1 day)
    Entry 3 close_date: null        (last entry — no next entry to reference)

PATTERN RULES (only set these fields when date_source = "computed_from_pattern"):
  open_day_of_week  → day of week when the item opens (full name: "Monday"–"Sunday"); null if not stated
  close_day_of_week → day of week when the item is due (full name: "Monday"–"Sunday"); null if not stated
    CRITICAL: if the submission deadline falls on the SAME day as the session (e.g. lab on Friday,
    submit by 11:55 PM Friday), set close_day_of_week: null — do NOT repeat the same day name.
    The app automatically uses open_date as the close_date when close_day_of_week is null.
    Only set close_day_of_week when the deadline is a DIFFERENT day of the week than the session
    (e.g. lab on Thursday, report due the following Sunday → close_day_of_week: "Sunday").
  frequency            → "weekly" or "biweekly" (every two weeks); use "weekly" if repeating but interval not specified
  starts_week          → semester week number when pattern first occurs (1 = first week of classes); 1 if not stated
  starts_week_explicit → true when the outline explicitly names the starting week (e.g. "starting week 2",
                         "weeks 2-12", "beginning in week 3"). false when week 1 is used as the default
                         because no week was mentioned. When true, the app schedules automatically
                         without asking the student to confirm the start date.
  totalCount           → total number of instances; use the matching gradingComponent's totalCount if it maps to this pattern

IN-CLASS QUIZZES AND PARTICIPATION — do NOT infer dates from the lecture timetable:
  If a quiz, participation activity, or class response item (e.g. Top Hat) is described as
  happening "in class" or "during lecture" but the outline gives NO specific dates, NO recurring
  day name, and NO explicit count or frequency:
    → date_source: "unknown", all date/time fields null, requires_section_selection: false
  The lecture meeting schedule in sections[] is NOT a date source for such items.
  Example: "Top Hat quizzes will be administered in class" with no dates → date_source: "unknown"
  Contrast: "weekly quiz every Thursday during class" → date_source: "computed_from_pattern", close_day_of_week: "Thursday"
  NOTE: This rule applies to quizzes and class participation only — NOT to lab assessments.
  Lab assessments always follow the SECTION-DEPENDENT DATE RULES below.

CONDITIONAL ASSESSMENTS:
  conditional: true → when an assessment gives two or more mutually exclusive options with different dates
    (e.g. "Topic A due May 15 OR Topic B due May 20", "Option 1 or Option 2 — different deadlines")
  When conditional, create a SEPARATE assessment entry for each option, all with conditional: true and the same base name.
  conditional: false → all other cases

SECTION-DEPENDENT DATE RULES:
  Always populate the sections[] array with ALL section types from the timetable — see SECTION
  COMPLETENESS above. Then apply these rules for scheduling assessments:
  1. meetingDays MUST always be full English day names: ["Monday"], ["Thursday"], ["Monday","Wednesday","Friday"], etc.
     NEVER use abbreviations (M, T, W, R, F) or letter codes — always expand to the full name.
     Single-letter timetable codes: M=Monday, T=Tuesday, W=Wednesday, R=Thursday, F=Friday, S=Saturday, U=Sunday.
     "R" in timetables means Thursday — NOT Friday, NOT "R". Always write "Thursday".
     "T" in timetables means Tuesday — NOT Thursday, NOT "T". Always write "Tuesday".
     Multi-letter DAY codes expand to ALL listed days — never drop any day from the sequence.
     CRITICAL: distinguish section codes (T01, T02, B01…) from day codes (M, T, W, R, F, MWF, TR…).
       "T01" or "T02" are SECTION IDENTIFIERS — they say nothing about the day of the week.
       "M", "R", "MWF", "TR" written in the DAYS column are DAY CODES — expand them as below.
     Example: timetable row "T01  R  11:00-11:50" → section:"T01", meetingDays:["Thursday"]
     Example: timetable row "T02  M  16:00-16:50" → section:"T02", meetingDays:["Monday"]
     Example: timetable row "L01  MWF  10:00-10:50" → section:"L01", meetingDays:["Monday","Wednesday","Friday"]
     Example: timetable row "L01  TR  08:00-09:15"  → section:"L01", meetingDays:["Tuesday","Thursday"]
  2. For in-person labs or tutorials where MULTIPLE lab/tutorial sections exist with DIFFERENT
     meeting days (e.g. B01 on Tuesday, B02 on Thursday — or any time the lab day depends on
     which section the student registered for):
     - date_source: "computed_from_pattern"
     - needs_semester_start: true
     - requires_section_selection: true
     - open_day_of_week: null   ← MUST be null; the day is resolved from the student's section choice
     - close_day_of_week: null  ← MUST be null; the day is resolved from the student's section choice
     - Set frequency, starts_week, totalCount from the outline text
     This applies even when there is only one lecture section — what matters is whether there are
     multiple LAB sections on different days, not whether there are multiple lecture sections.
  3. For in-person labs where ALL lab sections meet on the SAME day (or only one lab section exists):
     - date_source: "computed_from_pattern"
     - needs_semester_start: true
     - requires_section_selection: false
     - open_day_of_week: "[that day]"   ← set directly since all sections agree
     - Set frequency, starts_week, totalCount from the outline text
  4. For online or take-home assessments with a fixed close day (e.g. "due every Sunday") that doesn't
     depend on the student's section, set requires_section_selection: false and set the day fields directly.

SCOPE — extract ALL graded items, regardless of whether dates are known:
  - Items with concrete dates → date_source: "explicit"
  - Items with a recurring weekly/biweekly pattern → date_source: "computed_from_pattern"
  - Items in gradingComponents with no dates or pattern → date_source: "unknown" (still add to assessments array)
  Do NOT add "Opens"/"Due" to assessment names — the display layer adds those labels.

CORRECT EXAMPLES:
  "May 13-15"                                   → date_source: "explicit", open_date: "2026-05-13", close_date: "2026-05-15", both times null
  "opens May 19 at 8am, due May 20 at 11:59pm"  → date_source: "explicit", open_date: "2026-05-19", open_time: "08:00", close_date: "2026-05-20", close_time: "23:59"
  "Due May 21"                                   → date_source: "explicit", open_date: null, close_date: "2026-05-21", both times null
  "Midterm: Feb 10, 8:00–9:10 AM"               → open_date: "2026-02-10", open_time: "08:00", close_date: null, close_time: null  (end time 9:10 is NOT stored)
  "Quiz available 48 hours"                      → do NOT calculate close time; store whatever dates are literally written, times null
  "Due every Sunday at 11:59pm"                  → date_source: "computed_from_pattern", needs_semester_start: true, close_day_of_week: "Sunday", close_time: "23:59", requires_section_selection: false
  "5 Labs beginning in the second week of classes" with multiple lab sections on different days
                                                → date_source: "computed_from_pattern", needs_semester_start: true, requires_section_selection: true, open_day_of_week: null, close_day_of_week: null, starts_week: 2, totalCount: 5, frequency: "weekly"
  "Final Exam — date TBD"                        → date_source: "unknown", all date/time fields null
  "Labs on Jan 26, Feb 2, Feb 9, Feb 21, Mar 2, Mar 9, Mar 16, Mar 23; solution due the day before
   the next lab"                                → 8 separate entries, date_source: "explicit":
  // Each close_date is independently computed — they are all different.
    { "name": "Lab 1", "open_date": "2026-01-26", "close_date": "2026-02-01", "close_date_derived": true }
    { "name": "Lab 2", "open_date": "2026-02-02", "close_date": "2026-02-08", "close_date_derived": true }
    { "name": "Lab 3", "open_date": "2026-02-09", "close_date": "2026-02-20", "close_date_derived": true }
    { "name": "Lab 4", "open_date": "2026-02-21", "close_date": "2026-03-01", "close_date_derived": true }
    { "name": "Lab 5", "open_date": "2026-03-02", "close_date": "2026-03-08", "close_date_derived": true }
    { "name": "Lab 6", "open_date": "2026-03-09", "close_date": "2026-03-15", "close_date_derived": true }
    { "name": "Lab 7", "open_date": "2026-03-16", "close_date": "2026-03-22", "close_date_derived": true }
    { "name": "Lab 8", "open_date": "2026-03-23", "close_date": null, "close_date_derived": true }  ← last lab: no next lab, no explicit date stated`

export async function parseCourseOutline(pdfBase64, apiKey) {
  if (isDevMode()) {
    await new Promise(r => setTimeout(r, 700))
    return structuredClone(MOCK_COURSE)
  }

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [
            { inline_data: { mime_type: 'application/pdf', data: pdfBase64 } },
            { text: PARSE_PROMPT },
          ],
        }],
        generationConfig: { temperature: 0 },
      }),
    }
  )

  if (!response.ok) {
    const err = await response.json().catch(() => ({}))
    // Gemini returns retry delay in error.details as { retryDelay: "30s" }
    const retryDetail = err.error?.details?.find(d => d.retryDelay)
    if (retryDetail) {
      const secs = Math.ceil(parseFloat(retryDetail.retryDelay))
      const error = new Error(err.error?.message || `Gemini API error (${response.status})`)
      error.retryAfter = secs
      throw error
    }
    // Daily quota exhausted — don't retry
    if (response.status === 429 && /quota|daily|TPD/i.test(err.error?.message || '')) {
      throw new Error(err.error?.message || 'Daily Gemini quota reached. Try again tomorrow.')
    }
    // Generic rate limit with no retry info — default backoff
    if (response.status === 429) {
      const error = new Error(err.error?.message || 'Rate limited by Gemini. Retrying shortly.')
      error.retryAfter = 30
      throw error
    }
    throw new Error(err.error?.message || `Gemini API error (${response.status})`)
  }

  const data = await response.json()
  const raw = data.candidates?.[0]?.content?.parts?.[0]?.text
  if (!raw) throw new Error('Gemini returned an empty response.')

  const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim()
  try {
    return JSON.parse(cleaned)
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/)
    if (match) return JSON.parse(match[0])
    throw new Error('Could not parse Gemini response as JSON.')
  }
}
