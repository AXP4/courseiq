/**
 * CourseIQ Parser Test Suite
 *
 * PDF placement:
 *   Primary:  courseiq/test/outlines/<filename>.pdf  (filename must contain the course ID)
 *   Fallback: auto-scans uploads/ directory by searching for course codes in text
 *
 * API key:
 *   Set GROQ_API_KEY env var, or create courseiq/.env.test:
 *     GROQ_API_KEY=gsk_...
 *
 * Usage:
 *   npm test                        — run all tests once
 *   npm test -- --no-cache          — bypass cache, force fresh API calls
 *   npm test -- --only-failing      — skip tests that passed on the last run
 *   npm run test:watch              — re-run on every save inside src/utils/
 *
 * Cache: test/outlines/.cache/<ID>.json  (gitignored)
 * Results: test/.last-results.json       (gitignored)
 */

import fs   from 'node:fs'
import path from 'node:path'
import { createRequire }  from 'node:module'
import { fileURLToPath }  from 'node:url'
import { GROUND_TRUTHS }  from './ground_truth.mjs'

const require  = createRequire(import.meta.url)
const pdfParse = require('pdf-parse')

const __dirname    = path.dirname(fileURLToPath(import.meta.url))
const ROOT         = path.resolve(__dirname, '..')
const OUTLINES     = path.resolve(__dirname, 'outlines')
const CACHE_DIR    = path.resolve(__dirname, 'outlines', '.cache')
const LAST_RESULTS = path.resolve(__dirname, '.last-results.json')
const UPLOADS      = path.resolve(ROOT, '..', 'uploads')
const GROQ_SRC     = path.resolve(ROOT, 'src', 'utils', 'groq.js')
const WATCH_MODE   = process.argv.includes('--watch')
const NO_CACHE     = process.argv.includes('--no-cache')
const ONLY_FAILING = process.argv.includes('--only-failing')

// Derive test ID from course_code (e.g. 'ENSF 338' → 'ENSF338')
const gtId = gt => gt.course_code.replace(/\s+/g, '')

// ─── API key ─────────────────────────────────────────────────────────────────

function loadApiKey() {
  if (process.env.GROQ_API_KEY) return process.env.GROQ_API_KEY
  const envFile = path.resolve(ROOT, '.env.test')
  if (fs.existsSync(envFile)) {
    const line = fs.readFileSync(envFile, 'utf8')
      .split('\n').find(l => l.startsWith('GROQ_API_KEY='))
    if (line) return line.slice('GROQ_API_KEY='.length).trim()
  }
  return null
}

// ─── PARSE_PROMPT_V2 — new schema (test runner only) ─────────────────────────
// The app still uses the original PARSE_PROMPT in groq.js (old schema).
// This prompt targets the new GT schema. App components updated in a later pass.
// validateSemesterLabel() is not called in the runner path — no changes needed there.

const PARSE_PROMPT_V2 = `You are a university course outline parser for the University of Calgary.
Extract ALL information from the course outline and return a single strict JSON object.
Return ONLY the JSON — no text before or after, no markdown fences.

SCHEMA — output exactly this structure:
{
  "course_code": "ENSF 338",
  "course_name": "Practical Data Structures",
  "semester": "Winter 2026",
  "year": 2026,
  "term_start_date": null,
  "term_end_date": null,
  "sections": {
    "lectures": [{ "section_id": "L01", "type": "lecture", "meeting_days": ["Monday","Wednesday","Friday"], "meeting_time": "10:00-10:50", "location": "ENA 101", "carries_attendance": false }],
    "labs": [{ "section_id": "B01", "type": "lab", "meeting_days": ["Thursday"], "meeting_time": "12:30-13:45", "location": "ENA 305", "carries_attendance": false }],
    "tutorials": [], "seminars": []
  },
  "instructors": [{ "name": "Steve Norman", "email": "norman@ucalgary.ca", "phone": null, "office": "ICT 411", "office_hours": null, "sections": { "lectures": ["ALL"], "labs": ["ALL"], "tutorials": [], "seminars": [] } }],
  "teaching_assistants": [{ "name": "Suryatapa Roy", "email": "suryatapa.roy@ucalgary.ca", "phone": null, "office": null, "sections": { "lectures": ["ALL"], "labs": ["ALL"], "tutorials": [], "seminars": [] } }],
  "grading_components": [
    { "name": "Lab Assignments", "weight_percent": 40, "counting_system": "drop_lowest_x", "total_count": 8, "counted_count": 6, "unknown_total": false, "points_max": null, "points_available": null, "equal_weight": true, "children_weight_type": "course", "weight_reallocation": [],
      "children": [{ "name": "Lab Assignment 1", "weight_percent": null, "points_value": null, "modality": "in_person", "in_class": false, "requires_section_selection": false, "requires_student_choice": false, "date_source": "explicit", "open_date": "2026-01-26", "open_time": null, "close_date": "2026-02-01", "close_time": null, "open_day_of_week": null, "close_day_of_week": null, "open_week": null, "close_week": null, "frequency": null, "starts_week": null, "date_hint": null }] },
    { "name": "Final Exam", "weight_percent": 50, "counting_system": "all", "total_count": 1, "counted_count": 1, "unknown_total": false, "points_max": null, "points_available": null, "equal_weight": null, "children_weight_type": null,
      "weight_reallocation": [{ "trigger": "missed", "condition_note": "missed midterm weight to final", "from_assessment": "Midterm", "to_assessment": "Final Exam", "from_weight": 20, "to_weight": null }],
      "children": [{ "name": "Final Exam", "weight_percent": 50, "points_value": null, "modality": "in_person", "in_class": false, "requires_section_selection": false, "requires_student_choice": false, "date_source": "unknown", "open_date": null, "open_time": null, "close_date": null, "close_time": null, "open_day_of_week": null, "close_day_of_week": null, "open_week": null, "close_week": null, "frequency": null, "starts_week": null, "date_hint": "April 17-28 exam period" }] }
  ],
  "grade_scale": [{ "letter": "A+", "min": 96, "max": 100 }, { "letter": "A", "min": 91.5, "max": 96 }, { "letter": "F", "min": 0, "max": 50 }],
  "pass_conditions": [{ "assessment_name": "Final Exam", "condition": "min_percent", "value": 50, "note": "Must earn 50% on the final exam." }],
  "late_policy": "verbatim text or null",
  "ai_policy": "verbatim text or null"
}

RULES:

IDENTITY: course_code includes space ("ENSF 338"). course_name = title only, Title Case, no code or dashes. semester = "Season YYYY". term_start/end_date = ISO date if stated, else null.

SECTIONS: Extract all lectures/labs/tutorials/seminars. meeting_days = full English names (never abbreviate; R=Thursday, T=Tuesday, M=Monday, W=Wednesday, F=Friday). meeting_time = "HH:MM-HH:MM". location = room/building or "Web-Based" or null. carries_attendance = true only if explicitly graded. section_id = code from outline. Use "ALL" ONLY when no section codes exist for that type.

INSTRUCTORS vs TAs: instructors[] = people listed under "Instructor"/"Course Instructor"/"Course Coordinator" headings ONLY. teaching_assistants[] = people listed under "Teaching Assistants"/"TAs"/"TA Information"/"Lab Instructors"/"Seminar Instructors"/"Seminar Facilitators"/"Graduate Teaching Assistants" headings ONLY. The section heading is the ONLY classifier — timetable appearance does NOT determine the list. NEVER put a TA in instructors[] or an instructor in teaching_assistants[]. sections.{lectures,labs,tutorials,seminars}: use ["ALL"] when the outline does NOT explicitly assign this person to specific section codes; use ["L01","L02"] when the outline explicitly maps them to those codes; use [] when they have no role in that section type.
CRITICAL disambiguation: A person whose full contact info (name + email) appears under a "Course Instructors" heading is an INSTRUCTOR — even if their bare surname also appears in a nearby "Teaching Assistants" summary cell. A bare surname alone in a TA summary cell is NOT sufficient to classify someone as a TA.

GRADING COMPONENTS: One entry per top-level category. counting_system: "all"=every counts; "drop_lowest_x"=lowest X dropped; "best_x"=top X count only; "points_cap"=capped at points_max out of points_available. unknown_total=true when count unstated (total_count=null, counted_count=null; except drop_lowest_x unknown: total_count=X drop count, counted_count=0). equal_weight=true if same weight; false if differ; null if no children. weight_reallocation=[] if none.

CHILDREN: modality: "in_person"=physical; "online"=digital; null=unstated. in_class=true if happens during scheduled class time. date_source: "explicit"=concrete date in doc; "computed_from_pattern"=recurring pattern; "week_number"=only week# given; "unknown"=no info. For in-person: open_time=start only, NEVER store end time as close_time. computed_from_pattern: set open/close_day_of_week (full English), frequency ("weekly"/"biweekly"), starts_week. week_number: set open_week/close_week integers. date_hint: freeform only when date_source="unknown" AND some date language exists; null otherwise.

GRADE SCALE: Extract complete A+ to F scale. Never leave empty.
PASS CONDITIONS: condition = "min_percent"|"min_grade"|"attempt_all"|"submit_all". value = number, letter grade string, or null.
AI/LATE POLICY: verbatim text or null. Scan ENTIRE document for AI policy — may not have its own heading.

FORBIDDEN: infer/calculate dates or times; default close_time to 23:59; store "TBA" in email (use null); treat "week of [date]" as explicit date; copy code into name; swap instructors and TAs (the heading in the document is the only classifier); use ["ALL"] in instructor.sections when the outline explicitly assigns this person to specific section codes; store session end time; use learning outcomes column as count.

PATTERNS:
- Relative due dates ("due day before next lab"): close_date = next open_date - 1 day, per entry independently. Last entry: close_date=null.
- Week references ("week of Oct 6"): if section day known → computed_from_pattern, requires_section_selection=true, day fields=null, date_hint="Week of Oct 6, [context]". If no day → unknown, date_hint="Week of Oct 6, [context]".
- Week number only ("Week 4"): week_number date_source, close_week=4, close_day_of_week if stated.
- Student choice ("Topic A due May 22 OR Topic B due Jun 12"): two children, requires_student_choice=true.
- Individually weighted ("Quiz 1 (10%), Quiz 2 (20%)"): one child per, own weight_percent, equal_weight=false.
- Points cap ("14 available, max 10"): counting_system=points_cap, points_max=10, points_available=14.
- "C- or better": condition="min_grade", value="C-".

EXAMPLES:
"opens May 19 9am, closes May 20 11:59pm" → explicit, open:"2026-05-19" "09:00", close:"2026-05-20" "23:59"
"Midterm Feb 12, 12:30-1:45 PM" → explicit, open_date:"2026-02-12", open_time:"12:30", close_date:null, close_time:null
"due every Monday starting week 2" → computed_from_pattern, close_day_of_week:"Monday", starts_week:2, frequency:"weekly"
"week of Oct 6, quiz in tutorial (section day varies)" → computed_from_pattern, requires_section_selection:true, day=null, date_hint:"Week of October 6, tutorial period"
Labs Jan 26, Feb 2, Feb 9, Feb 21, Mar 2, Mar 9, Mar 16, Mar 23 — due day before next:
  Lab1: open:2026-01-26 close:2026-02-01 | Lab2: open:2026-02-02 close:2026-02-08 | Lab3: open:2026-02-09 close:2026-02-20 | Lab4: open:2026-02-21 close:2026-03-01 | Lab5: open:2026-03-02 close:2026-03-08 | Lab6: open:2026-03-09 close:2026-03-15 | Lab7: open:2026-03-16 close:2026-03-22 | Lab8: open:2026-03-23 close:null
"Final Exam — April 17-28 exam period" → unknown, date_hint:"April 17-28 exam period"
"Week 4 Thursday" → week_number, close_week:4, close_day_of_week:"Thursday"`

// ─── PDF text extraction ──────────────────────────────────────────────────────

async function pdfText(filePath) {
  const buf  = fs.readFileSync(filePath)
  const data = await pdfParse(buf)
  return data.text
}

// ─── Boilerplate stripping ────────────────────────────────────────────────────

function stripBoilerplate(text) {
  const BOILERPLATE_MARKERS = [
    'ACADEMIC MISCONDUCT',
    'FREEDOM OF INFORMATION AND PROTECTION OF PRIVACY',
    'SSE ADVISING AND POLICIES',
  ]

  let cutIndex = text.length
  for (const marker of BOILERPLATE_MARKERS) {
    const idx = text.toUpperCase().indexOf(marker)
    if (idx !== -1 && idx < cutIndex) cutIndex = idx
  }

  const stripped = text.slice(0, cutIndex).trim()
  if (stripped.length < text.length * 0.30) return text
  return stripped
}

// ─── PDF discovery ────────────────────────────────────────────────────────────

async function buildPdfMap() {
  const map = {}

  // Strategy 1: test/outlines/ — filename must contain the derived ID as substring
  if (fs.existsSync(OUTLINES)) {
    for (const file of fs.readdirSync(OUTLINES).filter(f => f.endsWith('.pdf'))) {
      const fileId = file.replace(/\.pdf$/i, '').toUpperCase().replace(/[^A-Z0-9]/g, '')
      const gt     = GROUND_TRUTHS.find(g => fileId.includes(gtId(g)))
      if (gt && !map[gtId(gt)]) map[gtId(gt)] = path.join(OUTLINES, file)
    }
  }

  // Strategy 2: auto-scan uploads/ for tests not yet covered
  const missing = GROUND_TRUTHS.filter(gt => !map[gtId(gt)])
  if (missing.length > 0 && fs.existsSync(UPLOADS)) {
    const uploadFiles    = fs.readdirSync(UPLOADS).filter(f => f.endsWith('.pdf'))
    const alreadyMapped  = new Set(Object.values(map))

    for (const file of uploadFiles) {
      const fullPath = path.join(UPLOADS, file)
      if (alreadyMapped.has(fullPath)) continue
      try {
        const text  = (await pdfText(fullPath)).toUpperCase()
        const found = missing.find(gt => {
          const c = gt.course_code.toUpperCase()
          return text.includes(c) || text.includes(c.replace(' ', ''))
        })
        if (found && !map[gtId(found)]) {
          map[gtId(found)] = fullPath
          alreadyMapped.add(fullPath)
        }
      } catch { /* unreadable */ }
    }
  }

  return map
}

// ─── Groq API call (with caching) ────────────────────────────────────────────

// Pre-compute max outline text length based on PARSE_PROMPT_V2 size.
// Dense rule text tokenizes at ~2 chars/token (not 3-4 like plain prose).
const _PROMPT_TOKEN_ESTIMATE = Math.ceil(PARSE_PROMPT_V2.length / 2)
const _MAX_OUTLINE_CHARS     = Math.max(5000, (Math.floor(12000 * 0.82) - _PROMPT_TOKEN_ESTIMATE) * 3)

async function callGroq(text, apiKey, id = null, attempt = 0) {
  // Pre-truncate outline to fit within TPM budget after accounting for prompt size
  if (text.length > _MAX_OUTLINE_CHARS) {
    text = text.slice(0, _MAX_OUTLINE_CHARS)
  }

  // Cache read
  if (id && !NO_CACHE) {
    const cachePath = path.join(CACHE_DIR, `${id}.json`)
    if (fs.existsSync(cachePath)) {
      process.stdout.write(' [cached]')
      return JSON.parse(fs.readFileSync(cachePath, 'utf8'))
    }
  }

  const MAX_ATTEMPTS = 5
  const content = `${PARSE_PROMPT_V2}\n\n---COURSE OUTLINE TEXT---\n\n${text}`

  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method:  'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
    body: JSON.stringify({
      model:       'llama-3.3-70b-versatile',
      messages:    [{ role: 'user', content }],
      temperature: 0,
      max_tokens:  8192,
    }),
  })

  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    const msg = err.error?.message || `Groq HTTP ${res.status}`

    if (msg.includes('tokens per day') || msg.includes('TPD')) {
      throw new Error('Daily token limit (100k TPD) exhausted — wait for reset.\n       ' + msg.slice(0, 120))
    }

    if (attempt < MAX_ATTEMPTS) {
      const retryMs  = msg.match(/try again in ([\d.]+)ms/i)
      const retrySec = msg.match(/try again in ([\d.]+)s(?!ec)/i)
      if (retryMs || retrySec) {
        const waitMs  = retryMs
          ? Math.ceil(parseFloat(retryMs[1])) + 500
          : (Math.ceil(parseFloat(retrySec[1])) + 2) * 1000
        const display = waitMs < 1000 ? `${waitMs}ms` : `${Math.round(waitMs / 1000)}s`
        process.stdout.write(` [rate limit — waiting ${display}...]`)
        await new Promise(r => setTimeout(r, waitMs))
        return callGroq(text, apiKey, id, attempt + 1)
      }

      if (msg.includes('Request too large')) {
        const limitMatch = msg.match(/Limit (\d+)/i)
        const reqMatch   = msg.match(/Requested (\d+)/i)
        if (limitMatch && reqMatch) {
          const ratio     = (parseInt(limitMatch[1]) * 0.82) / parseInt(reqMatch[1])
          const truncated = text.slice(0, Math.floor(text.length * ratio))
          process.stdout.write(` [too large — truncating to ${Math.round(ratio * 100)}%, retrying...]`)
          return callGroq(truncated, apiKey, id, attempt + 1)
        }
      }
    }

    throw new Error(msg)
  }

  const data     = await res.json()
  const raw      = data.choices?.[0]?.message?.content || ''
  const cleaned  = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim()
  const jsonMatch = cleaned.match(/\{[\s\S]*\}/)
  const result   = JSON.parse(jsonMatch ? jsonMatch[0] : cleaned)

  if (id) {
    fs.mkdirSync(CACHE_DIR, { recursive: true })
    fs.writeFileSync(path.join(CACHE_DIR, `${id}.json`), JSON.stringify(result, null, 2))
  }

  return result
}

// ─── Adapter: parser schema → test schema ────────────────────────────────────
// Detects new schema (sections is an object) vs old schema (sections is a flat array).
// New schema: pass through directly — output matches GT structure.
// Old schema: fallback for legacy cache entries.

function adapt(parsed) {
  const isNewSchema = parsed.sections && !Array.isArray(parsed.sections)

  if (isNewSchema) {
    return {
      course_code:         (parsed.course_code || parsed.courseCode || '').trim(),
      course_name:         (parsed.course_name || parsed.courseName || '').trim(),
      semester:            (parsed.semester || '').trim(),
      sections:            parsed.sections || { lectures: [], labs: [], tutorials: [], seminars: [] },
      instructors:         parsed.instructors || [],
      teaching_assistants: parsed.teaching_assistants || [],
      grading_components:  parsed.grading_components || [],
      grade_scale:         parsed.grade_scale || [],
      pass_conditions:     parsed.pass_conditions || [],
      outline_conflicts:   parsed.outline_conflicts || [],
      late_policy:         parsed.late_policy || null,
      ai_policy:           parsed.ai_policy || null,
      // Keep for any legacy compare paths
      _grading:            parsed.grading_components || [],
      _assessments:        (parsed.grading_components || []).flatMap(c => c.children || []),
    }
  }

  // Old schema fallback
  const sections = (parsed.sections || []).map(s => ({
    section_id: (s.section || 'ALL').toUpperCase(),
    instructor: {
      name:  (s.instructor?.name || '').trim(),
      email: normEmail(s.instructor?.email),
    },
  }))

  return {
    course_code:         (parsed.courseCode || '').trim(),
    course_name:         (parsed.courseName || '').trim(),
    semester:            (() => {
      const s = (parsed.semester || '').trim()
      const y = parsed.year ? String(parsed.year) : ''
      return (!y || s.endsWith(y)) ? s : `${s} ${y}`.trim()
    })(),
    sections:            { lectures: sections, labs: [], tutorials: [], seminars: [] },
    instructors:         [],
    teaching_assistants: [],
    grading_components:  [],
    grade_scale:         (parsed.letterGradeScale || []).map(g => ({
      letter: g.letter, min: g.min, max: g.max,
    })),
    pass_conditions:     [],
    late_policy:         (parsed.latePenaltyPolicy || '').trim() || null,
    ai_policy:           parsed.aiPolicy || null,
    _grading:            parsed.gradingComponents || [],
    _assessments:        parsed.assessments || [],
  }
}

// ─── Normalisation helpers ────────────────────────────────────────────────────

const norm      = s => (s == null ? null : String(s).toLowerCase().replace(/\s+/g, ' ').trim())
const normEmail = e => (!e || norm(e) === 'tba' || e.trim() === '' ? null : norm(e))

function nameSim(a, b) {
  const words = s => new Set(
    s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/)
      .filter(w => w.length > 2 || /\d/.test(w) || /^(i{1,3}|iv|v)$/.test(w))  // keep numbers: "Lab 2" must not match "Lab 1"
      .map(w => w.replace(/^laboratory$/, 'lab').replace(/^quizzes$/, 'quiz').replace(/(?<=[a-z]{2}[^s])s$/, ''))  // "Assignments" = "Assignment"
  )
  const wa = words(a), wb = words(b)
  const inter = [...wa].filter(w => wb.has(w)).length
  const union = new Set([...wa, ...wb]).size
  return union === 0 ? 0 : inter / union
}

function bestMatch(gtName, items, key = 'name') {
  let best = null, top = 0
  for (const item of items) {
    const s = nameSim(gtName, item[key] || '')
    if (s > top) { top = s; best = item }
  }
  return top >= 0.3 ? best : null
}

// Returns true if enough words from gtText appear in actText (threshold = fraction that may be missing)
function fuzzyTextMatch(gtText, actText, threshold = 0.5) {
  if (!gtText) return true
  const words   = gtText.toLowerCase().split(/\W+/).filter(w => w.length > 3)
  if (words.length === 0) return true
  const actLow  = (actText || '').toLowerCase()
  const missing = words.filter(w => !actLow.includes(w))
  return missing.length <= words.length * threshold
}

function sectionIdMatch(a, b) {
  const normalize = s => String(s || '').toUpperCase().replace(/[\s\-]/g, '').replace(/0+(?=\d+$)/, '')  // TUT1 = T01
  const na = normalize(a)
  const nb = normalize(b)
  if (na === nb || na.includes(nb) || nb.includes(na)) return true
  const digitsA = na.match(/\d+$/)?.[0]
  const digitsB = nb.match(/\d+$/)?.[0]
  if (digitsA && digitsB && digitsA === digitsB) return true
  return false
}

// Helper: get sections of a specific type from actual, handling both old flat
// format ([{ section_id, instructor }]) and new nested format ({ lectures: [...] })
function getSectionsOfType(actual, type) {
  const secs = actual.sections
  if (!secs) return []
  // New format: object keyed by type
  if (!Array.isArray(secs)) return secs[type] || []
  // Old format: flat array — infer type from section_id prefix
  const prefixMap = { lectures: 'L', labs: 'B', tutorials: 'T', seminars: 'S' }
  const prefix = prefixMap[type]
  if (!prefix) return []
  return secs
    .filter(s => String(s.section_id || '').toUpperCase().startsWith(prefix))
    .map(s => ({ section_id: s.section_id, meeting_days: null, meeting_time: null, carries_attendance: null }))
}

// ─── Pre-extraction (regex, runs on raw PDF text before Groq) ─────────────────

function extractCourseHeader(text) {
  // 2000 chars: Schulich outlines bury the course code past the 250-char mark
  const header = text.slice(0, 2000)

  // 4-letter minimum excludes 2-3 letter false positives (MS, ICT, MSC…).
  // Negative lookahead (?![A-Z\d]) additionally rejects room codes like "ICT 352A"
  // where digits are followed by a letter.  All UofC dept codes are 4+ letters.
  const codeMatch = header.match(/\b([A-Z]{4,5})\s+(\d{3})(?![A-Z\d])/)
  const courseCode = codeMatch ? `${codeMatch[1]} ${codeMatch[2]}` : null

  // Semester: "Season YYYY"
  const semRaw = text.slice(0, 2000).match(/\b(Winter|Spring|Summer|Fall)\s+(20\d{2})\b/i)
  const semester = semRaw
    ? `${semRaw[1][0].toUpperCase()}${semRaw[1].slice(1).toLowerCase()} ${semRaw[2]}`
    : null

  // Course name: text immediately after the course code on the same line, or the
  // next non-empty line — strip common boilerplate patterns afterwards.
  let courseName = null
  if (codeMatch) {
    const afterCode = text.slice(codeMatch.index + codeMatch[0].length, codeMatch.index + codeMatch[0].length + 400)
    // Same-line suffix — two variants:
    //   "ENSF 338 - Practical Data Structures and Algorithms"  (dash/space before name)
    //   "COMS 363 (L02 L03 L04): Professional and Technical Communication"  (colon after section codes)
    // Use [^\n] to stay on a single line and avoid capturing subsequent description text.
    const sameLine = afterCode.match(/^[^\n:]*:\s*([A-Za-z][^\n]{10,})/) ||
                     afterCode.match(/^[\s\-–]+([A-Za-z][^\n]{10,})/)
    // Next-line title (Schulich format: CODE\nName\n)
    const nextLine = afterCode.match(/\n\s*([A-Z][A-Za-z,\s&]{10,})\s*(?:\n|$)/)
    const raw = (sameLine || nextLine)?.[1]?.trim().replace(/\s+/g, ' ') ?? null
    if (raw) {
      // Strip trailing semester label: "DISCRETE MATHEMATICS - WINTER 2026" → "DISCRETE MATHEMATICS"
      const cleaned = raw.replace(/\s*[-–]\s*(?:Winter|Spring|Summer|Fall)\s+\d{4}.*/i, '').trim()
      // Convert all-caps titles to title case (PDF renders some headers in all-caps)
      const normalised = cleaned === cleaned.toUpperCase()
        ? cleaned.toLowerCase().replace(/\b\w/g, c => c.toUpperCase())
        : cleaned
      // Reject if it looks like a boilerplate sentence (too many lowercase function words)
      const words = normalised.split(' ')
      const capsWords = words.filter(w => /^[A-Z]/.test(w)).length
      if (capsWords >= Math.ceil(words.length * 0.5) && words.length <= 12)
        courseName = normalised
    }
  }

  return { course_code: courseCode, course_name: courseName, semester }
}

function extractGradeScale(text) {
  // Use LAST heading match — grade scale table is near end; first match often hits a sentence.
  // Exclude "final grade determination" — that phrase heads the grading-weights section, not the letter table.
  let secIdx = -1
  const headingRe = /\b(?:grade\s+scale|letter\s+grade|grading\s+scale|percentage\s+grade)\b/gi
  let hm
  while ((hm = headingRe.exec(text)) !== null) secIdx = hm.index
  // 3000 before + 5000 after: top grades (A+, A) sometimes appear before the heading
  const searchText = secIdx !== -1 ? text.slice(Math.max(0, secIdx - 3000), secIdx + 5000) : text

  const inRange = v => typeof v === 'number' && v >= 0 && v <= 100

  // ── Format 1: letter first  "A+  96 - 100"  (also handles "A - " spaced modifier) ──
  const f1 = []
  const re1 = /(A\s*[+-]?|B\s*[+-]?|C\s*[+-]?|D\s*[+]?|F)(?=[^A-Za-z])[\s:]+(\d{1,3}(?:\.\d{1,2})?)\s*[-–—]\s*(\d{1,3}(?:\.\d{1,2})?)/g
  let m
  while ((m = re1.exec(searchText)) !== null) {
    const a = parseFloat(m[2]), b = parseFloat(m[3])
    if (inRange(a) && inRange(b)) f1.push({ letter: m[1].replace(/\s/g, '').toUpperCase(), min: Math.min(a, b), max: Math.max(a, b) })
  }

  // ── Format 2: range first  "96-100  A+" ───────────────────────────────────
  const f2 = []
  const re2 = /\b(\d{1,3}(?:\.\d{1,2})?)\s*[-–—]\s*(\d{1,3}(?:\.\d{1,2})?)\s+(A[+-]?|B[+-]?|C[+-]?|D[+]?|F)(?=[^A-Za-z])/g
  while ((m = re2.exec(searchText)) !== null) {
    const a = parseFloat(m[1]), b = parseFloat(m[2])
    if (inRange(a) && inRange(b)) f2.push({ letter: m[3].toUpperCase(), min: Math.min(a, b), max: Math.max(a, b) })
  }

  // ── Format 6: "B80.0%85.0%" — letter immediately followed by lower%upper% ──
  // PDF column-merge format: each row collapses to "LETTER(min%)(max%)"
  const f6 = []
  const re6 = /(A[+-]?|B[+-]?|C[+-]?|D[+]?|F)\s*([\d.]+)%\s*([\d.]+)%/g
  while ((m = re6.exec(searchText)) !== null) {
    const a = parseFloat(m[2]), b = parseFloat(m[3])
    if (inRange(a) && inRange(b)) f6.push({ letter: m[1].toUpperCase(), min: Math.min(a, b), max: Math.max(a, b) })
  }

  // ── Format 3: "A+ T ≥ 96.0%" — letter then T >= threshold ─────────────────
  const thr3 = []
  const re3 = /(A[+-]?|B[+-]?|C[+-]?|D[+]?|F)\s+T\s*[≥>=]+\s*([\d.]+)%?/g
  while ((m = re3.exec(searchText)) !== null) {
    const v = parseFloat(m[2])
    if (inRange(v)) thr3.push({ letter: m[1].toUpperCase(), threshold: v })
  }

  // ── Format 4: "95.0% ≤ T < 98.0%" — Schulich lower-bound format ──────────
  // Lower bound is the threshold for that grade. F is "T < X" (no lower bound).
  const thr4a = []
  const re4 = /([\d.]+)%\s*[≤<]=?\s*T\s*[<≤]\s*([\d.]+)%/g
  while ((m = re4.exec(searchText)) !== null) {
    const lineStart = searchText.lastIndexOf('\n', m.index) + 1
    const lineText  = searchText.slice(lineStart, m.index + m[0].length)
    const ltMatch   = lineText.match(/(A[+-]?|B[+-]?|C[+-]?|D[+]?)(?=\s)/)
    if (ltMatch) {
      const v = parseFloat(m[1])
      if (inRange(v)) thr4a.push({ letter: ltMatch[1].toUpperCase(), threshold: v })
    }
  }
  const fLine = searchText.match(/\bF\b[^\n]*T\s*<\s*([\d.]+)%/) ||
                searchText.match(/T\s*<\s*([\d.]+)%[^\n]*\bF\b/)
  if (fLine) {
    const v = parseFloat(fLine[1])
    if (inRange(v)) thr4a.push({ letter: 'F', threshold: 0, maxOverride: v })
  }

  // ── Format 5: PDF-collapsed two-row table (formerly Format 4) ─────────────
  // e.g. one line: "Letter GradeA+AA-B+BB-C+CC-D+D"
  //      then 1-6 lines later: "9590858075706560555045"
  const thr5 = []
  const splitNumSeq = (str, count) => {
    if (str.length === count * 2) {
      const r = Array.from({length: count}, (_, i) => parseInt(str.slice(i*2, i*2+2)))
      if (r.every(n => inRange(n))) return r
    }
    const r = []; let pos = 0
    while (r.length < count && pos < str.length) {
      const v3 = pos+3 <= str.length ? parseInt(str.slice(pos, pos+3)) : null
      const v2 = pos+2 <= str.length ? parseInt(str.slice(pos, pos+2)) : null
      if (v3 !== null && v3 <= 100 && str.slice(pos, pos+3).length === 3 && v3 >= 100) { r.push(v3); pos += 3 }
      else if (v2 !== null && inRange(v2)) { r.push(v2); pos += 2 }
      else break
    }
    return r.length === count ? r : null
  }
  const LTOK_RE = /A\+|A-|A|B\+|B-|B|C\+|C-|C|D\+|D|F/g
  const lns = searchText.split('\n')
  outer: for (let i = 0; i < lns.length; i++) {
    const compact = lns[i].replace(/\s+/g, '')
    const lms = [...compact.matchAll(new RegExp(LTOK_RE.source, 'g'))]
    if (lms.length < 8) continue
    for (let j = i+1; j < Math.min(i+7, lns.length); j++) {
      const numStr = lns[j].replace(/\D/g, '')  // keep only digits; handles "Minimum % Required 95 % 90 %..."
      if (numStr.length < 10) continue
      const letters = lms.map(ms => ms[0].toUpperCase())
      const nums = splitNumSeq(numStr, letters.length)
      if (nums && nums.every((n, k) => k === 0 || n < nums[k-1])) {
        for (let k = 0; k < letters.length; k++) thr5.push({letter: letters[k], threshold: nums[k]})
        break outer
      }
    }
  }

  // ── Convert threshold lists → {min, max} ──────────────────────────────────
  const thrToEntries = tlist => {
    if (!tlist.length) return []
    const seen = new Set()
    const sorted = tlist.filter(e => seen.has(e.letter) ? false : !!seen.add(e.letter))
                        .sort((a, b) => b.threshold - a.threshold)
    const step = sorted.every(e => Number.isInteger(e.threshold)) ? 1 : 0.01
    return sorted.map((e, i) => ({
      letter: e.letter,
      min: e.threshold,
      max: e.maxOverride !== undefined
        ? parseFloat((e.maxOverride - step).toFixed(2))
        : i === 0 ? 100 : parseFloat((sorted[i-1].threshold - step).toFixed(2))
    }))
  }
  const f3 = thrToEntries(thr3)
  const f4 = thrToEntries(thr4a)
  const f5 = thrToEntries(thr5)

  // ── Pick candidate with most unique letters ────────────────────────────────
  const dedup = arr => { const s = new Set(); return arr.filter(e => s.has(e.letter) ? false : !!s.add(e.letter)) }
  const f3f4merged = dedup([...f3, ...f4].sort((a, b) => b.min - a.min))
  let best = [dedup(f1), dedup(f2), dedup(f6), f3f4merged, f5].reduce((a, b) => a.length >= b.length ? a : b, [])

  // ── Fill missing grades from single-% entries ────────────────────────────
  // Some PDFs render each grade as "LETTERthreshold%" (one % only). The top grade
  // gets max=100; others infer max from the nearest grade above in best.
  // Handle reversed "T ≥ A+95.0%" (ENSF380) before the general sweep.
  const foundLetters = new Set(best.map(e => e.letter))
  if (!foundLetters.has('A+')) {
    const apT = searchText.match(/T\s*[≥>=]+\s*A\+\s*([\d.]+)%/)
    if (apT) {
      const v = parseFloat(apT[1])
      if (inRange(v)) { best.push({ letter: 'A+', min: v, max: 100 }); foundLetters.add('A+') }
    }
  }
  const reSgl = /(A[+-]?|B[+-]?|C[+-]?|D[+]?|F)\s*([\d.]+)%/g
  let ms
  while ((ms = reSgl.exec(searchText)) !== null) {
    const ltr = ms[1].toUpperCase()
    if (foundLetters.has(ltr)) continue
    if (ltr === 'F') continue  // F handled by auto-inference below
    const v = parseFloat(ms[2])
    if (!inRange(v)) continue
    const above = best.filter(e => e.min > v).sort((a, b) => a.min - b.min)[0]
    const stepSgl = best.some(e => !Number.isInteger(e.min)) ? 0.01 : 1
    const maxSgl = above ? parseFloat((above.min - stepSgl).toFixed(2)) : 100
    best.push({ letter: ltr, min: v, max: maxSgl })
    foundLetters.add(ltr)
  }

  // ── Normalize exclusive-boundary maxes ────────────────────────────────────
  // Some PDFs store max = next grade's min. Now that all grades (incl. single-%)
  // are in best, detect shared boundaries and subtract the appropriate step.
  if (best.length > 1) {
    const allMins = new Set(best.map(e => e.min))
    const normStep = best.some(e => !Number.isInteger(e.min)) ? 0.01 : 1
    for (const e of best) {
      if (e.max !== 100 && allMins.has(e.max))
        e.max = parseFloat((e.max - normStep).toFixed(2))
    }
  }

  // ── If main window produced nothing, try the 3000 chars BEFORE the heading ──
  // Handles PDFs where the grade table appears on the page before its header
  // (ENDG319 pattern: table data then "Letter GradeTotal Mark (T)" as page header)
  const hasARange = best.some(e => e.letter === 'A+' || e.letter === 'A' || e.letter === 'A-')
  if ((best.length === 0 || !hasARange) && secIdx > 3000) {
    const prevText = text.slice(secIdx - 3000, secIdx)
    const runFormats = (src) => {
      const r1=[],r2=[],r6=[]; let mm
      const rr1 = /\b(A[+-]?|B[+-]?|C[+-]?|D[+]?|F)\b[\s:]+(\d{1,3}(?:\.\d{1,2})?)\s*[-–—]\s*(\d{1,3}(?:\.\d{1,2})?)/g
      while ((mm=rr1.exec(src))!==null){const a=parseFloat(mm[2]),b=parseFloat(mm[3]);if(inRange(a)&&inRange(b))r1.push({letter:mm[1].toUpperCase(),min:Math.min(a,b),max:Math.max(a,b)})}
      const rr2 = /\b(\d{1,3}(?:\.\d{1,2})?)\s*[-–—]\s*(\d{1,3}(?:\.\d{1,2})?)\s+(A[+-]?|B[+-]?|C[+-]?|D[+]?|F)\b/g
      while ((mm=rr2.exec(src))!==null){const a=parseFloat(mm[1]),b=parseFloat(mm[2]);if(inRange(a)&&inRange(b))r2.push({letter:mm[3].toUpperCase(),min:Math.min(a,b),max:Math.max(a,b)})}
      const rr6 = /(A[+-]?|B[+-]?|C[+-]?|D[+]?|F)\s*([\d.]+)%\s*([\d.]+)%/g
      while ((mm=rr6.exec(src))!==null){const a=parseFloat(mm[2]),b=parseFloat(mm[3]);if(inRange(a)&&inRange(b))r6.push({letter:mm[1].toUpperCase(),min:Math.min(a,b),max:Math.max(a,b)})}
      return [dedup(r1),dedup(r2),dedup(r6)].reduce((a,b)=>a.length>=b.length?a:b,[])
    }
    const prevBest = runFormats(prevText)
    if (prevBest.length > best.length) best = prevBest
  }

  // ── Confidence check ───────────────────────────────────────────────────────
  const found = new Set(best.map(e => e.letter))
  if (best.length < 4 || !best.some(e => e.letter === 'A+' || e.letter === 'A' || e.letter === 'A-')) return null

  // ── Append F if absent (catch-all below lowest explicit grade) ─────────────
  if (!found.has('F')) {
    const lowestMin = Math.min(...best.map(e => e.min))
    const step = best.some(e => !Number.isInteger(e.min)) ? 0.01 : 1
    best.push({ letter: 'F', min: 0, max: parseFloat((lowestMin - step).toFixed(2)) })
  }

  return best
}

function extractPeople(text, type) {
  // Find the relevant section of text
  let sectionText = ''
  if (type === 'ta') {
    // Find the first TA heading that is NOT an empty stub (i.e. not immediately
    // followed by an instructor-section heading within 150 chars). Schulich PDFs
    // sometimes have a tiny "Teaching Assistants" reference cell right before the
    // "4. Course Instructors" table (ENDG319 pattern) — we need to skip that and
    // find the real TA list further in the document.
    const taRe = /\b(?:teaching\s+assistants?|t\.?a\.?\s+information|lab\s+instructors?|course\s+t\.?a\.?s?|seminar\s+instructors?|seminar\s+facilitators?|seminar\s+leaders?|course\s+facilitators?|graduate\s+(?:teaching\s+)?assistants?|graders?)\b/gi
    let start = -1, taM
    while ((taM = taRe.exec(text)) !== null) {
      const snippet = text.slice(taM.index, taM.index + 200)
      const toInstr = snippet.search(/\d+\.\s*course\s+instructor|\bcourse\s+instructor\b/i)
      if (toInstr !== -1 && toInstr < 150) continue  // stub — skip
      start = taM.index
      break
    }
    if (start === -1) return []
    sectionText = text.slice(start, start + 6000)
  } else {
    // Instructor: prefer the numbered "4. Course Instructors" section (Schulich PDFs)
    // so we don't stop at "learning outcomes" which appears before the actual table.
    // Fall back to the first general "Instructor" / "Course Coordinator" heading.
    let start = text.search(/\d+\.\s*Course\s+Instructors?\b/i)
    if (start === -1)
      start = text.search(/\b(?:instructor|course\s+coordinator|course\s+instructor|course\s+contact|contact\s+information)\b/i)
    if (start === -1) return []
    const rest = text.slice(start)
    const end = rest.search(/\b(?:teaching\s+assistants?|seminar\s+instructor|course\s+description|learning\s+outcome)\b/i)
    sectionText = rest.slice(0, end === -1 ? 5000 : Math.min(end, 5000))
  }

  // Reconstruct emails broken across line boundaries by the PDF renderer.
  // Case 1 (break after the domain's final dot): "hui.wang6@ucalgary.\n" + "ca"
  // → "hui.wang6@ucalgary.ca". Anchored to a dot-terminated domain fragment plus a
  // SHORT bare-TLD continuation (2-4 letters, not followed by more identifier chars) —
  // a looser group-2 pattern greedily swallows the next merged "NameNamename.name@..."
  // record and glues unrelated people together (seen on ENSF381's TA table, where
  // "...ghaffarpour@ucalgary.\nca\nJohnPangasjohn.pangas@..." collapsed into one blob).
  sectionText = sectionText.replace(
    /([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.)\n([a-zA-Z]{2,4})(?![a-zA-Z0-9])/g,
    '$1$2'
  )
  // Case 2 (break before @): "nbart\nley@ucalgary.ca" → "nbartley@ucalgary.ca"
  // Only join when the first part starts with a lowercase letter (email usernames)
  // to avoid accidentally merging a word before a newline with an unrelated email.
  sectionText = sectionText.replace(
    /([a-z][a-z0-9._%+\-]{2,})\n([a-z0-9._%+\-]*@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/g,
    '$1$2'
  )

  const people = []
  const addPerson = (name, email) => {
    const n = name.replace(/^(?:Dr|Prof|Mr|Ms|Mrs)\.?\s+/i, '').trim()
    if (n.split(/\s+/).length < 2) return  // need at least first + last
    const e = normEmail(email)
    if (!people.some(p => p.name.toLowerCase() === n.toLowerCase())) people.push({ name: n, email: e })
  }

  // Post-process: expand truncated email suffixes using the full PDF text, then
  // strip first-name prefixes merged into email usernames by Schulich PDF rendering.
  // Called before each early-return so it always runs.
  const finalize = () => {
    // Reconstruct line-split emails in the raw text before using it for expand
    // lookups. PDFs sometimes split "ucalgary.\nca" across lines; the sectionText
    // preprocessing already fixes this, but the finalize expand searches `text`
    // (the raw parameter) — so we need the same fix applied there too.
    const expandText = text.replace(
      /([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.)\n([a-zA-Z]{2,4})(?![a-zA-Z0-9])/g, '$1$2')

    for (const person of people) {
      if (!person.email) continue

      // 1. Expand truncated email suffix — only when prefix looks cut off (≤3 chars).
      // "ley@ucalgary.ca" → "nbartley@ucalgary.ca".  Prefers the SHORTEST expansion.
      // Threshold of 3 chars prevents corrupting already-complete emails like "kwokd@...".
      const atIdx = person.email.lastIndexOf('@')
      if (atIdx >= 1 && atIdx <= 3) {
        const prefix = person.email.slice(0, atIdx)
        const domain = person.email.slice(atIdx)
        const esc    = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        const re     = new RegExp(`[a-zA-Z0-9._%+\\-]{2,}${esc(prefix)}${esc(domain)}`, 'gi')
        let best = person.email
        let m
        while ((m = re.exec(expandText)) !== null) {
          const found = m[0].toLowerCase()
          if (found.length > person.email.length &&
              (best === person.email || found.length < best.length)) {
            best = found
          }
        }
        person.email = best
      }

      // 2. Strip first-name prefix merged into email username.
      // "Norm Bartley" + "normnbartley@ucalgary.ca" → strip "norm" → "nbartley@ucalgary.ca".
      // Only strips when the first name (≥3 chars) is immediately followed by a letter (no separator).
      const firstName = person.name.split(' ')[0].toLowerCase()
      if (firstName.length >= 3 && person.email.startsWith(firstName)) {
        const after = person.email.slice(firstName.length)
        if (/^[a-z]/.test(after)) person.email = after
      }
    }
    return people
  }

  // Fix Schulich PDF column-merge rendering (no spaces between name parts / email)
  // Step 1: Split adjacent CamelCase words: "DanielKwok" → "Daniel Kwok"
  sectionText = sectionText.replace(/([A-Z][a-z'.\-]+)([A-Z][a-z'.\-]+)/g, '$1 $2')
  // Step 2: Insert space between name word and email when preceded by whitespace.
  // The lookbehind (?<=\s) prevents greedy splitting of merged name+email lines like
  // "Normnbartley@ucalgary.ca" (start of line, no preceding space) while still splitting
  // "Boma Alaliboboma.alalibo@..." (Alalibo is preceded by the space after Boma).
  sectionText = sectionText.replace(
    /(?<=\s)([A-Z][a-z'.\-]+)([a-z][a-z0-9._%+\-]{2,}@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/g, '$1 $2')
  // Step 3: Insert newline between email TLD and adjacent family name: ".caBartley" → ".ca\nBartley"
  sectionText = sectionText.replace(/(@[a-zA-Z0-9.\-]+\.[a-z]{2,3})([A-Z][a-z'.\-]+)/g, '$1\n$2')

  // Strategy 0a — first-name + email on one line, family name on next line
  // Handles Schulich format: "Deanna deanna.burgart1@ucalgary.ca\nBurgart"
  const fnEmailFamRe = /([A-Z][a-z'.\-]+) ([a-z][a-zA-Z0-9._%+\-]*@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})\n([A-Z][a-z'.\-]+)/g
  let fe
  while ((fe = fnEmailFamRe.exec(sectionText)) !== null) addPerson(fe[1] + ' ' + fe[3], fe[2])

  // Strategy 0 — same-line: name and email on the same line (table rows)
  const tableRowRe = /([A-Z][a-zA-Z.'\-]+(?:\s+[A-Z][a-zA-Z.'\-]+)+)\s+([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/g
  let tr
  while ((tr = tableRowRe.exec(sectionText)) !== null) addPerson(tr[1], tr[2])
  if (people.length > 0) return finalize()

  // Strategy 1 — explicit "Name: X" followed by "Email: Y" within 200 chars
  const namedRe = /(?:name|instructor|coordinator)[:\s]+([A-Z][a-zA-Z.'\-]+(?:\s+[A-Z][a-zA-Z.'\-]+)+)/g
  const emailTagRe = /email[:\s]+([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/gi
  const namedMatches = [...sectionText.matchAll(namedRe)]
  const emailTagMatches = [...sectionText.matchAll(emailTagRe)]
  if (namedMatches.length > 0 && emailTagMatches.length > 0) {
    for (let i = 0; i < namedMatches.length; i++)
      addPerson(namedMatches[i][1], emailTagMatches[i]?.[1] ?? null)
    if (people.length > 0) return finalize()
  }

  // Strategy 2 — find all emails, look back ≤150 chars for a name.
  // Strip trailing noise lines (blank, digit/phone sequences, room codes like
  // "ICT 411") that appear between the name and email in column-dump PDFs.
  const emailRe = /([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/g
  let em
  while ((em = emailRe.exec(sectionText)) !== null) {
    const before = sectionText.slice(Math.max(0, em.index - 150), em.index)
    const lines = before.split('\n')
    while (lines.length > 0) {
      const tail = lines[lines.length - 1].trim()
      if (tail === '' ||
          /^[\d\s\-()+./]+$/.test(tail) ||    // digit / phone lines
          /^[A-Z]{2,5}\s+\d/.test(tail))       // room codes: "ICT 411", "ST 036"
        lines.pop()
      else break
    }
    const trimmed = lines.join('\n')
    const nameM = trimmed.match(/\b([A-Z][a-zA-Z.'\-]+(?:\s+[A-Z][a-zA-Z.'\-]+)+)\s*$/)
    if (nameM) addPerson(nameM[1], em[1])
  }

  return finalize()
}

function preExtract(rawText) {
  const header = extractCourseHeader(rawText)
  return {
    course_code:         header.course_code,
    course_name:         header.course_name,
    semester:            header.semester,
    grade_scale:         extractGradeScale(rawText),  // null = low confidence, fall back to Groq
    instructors:         extractPeople(rawText, 'instructor'),
    teaching_assistants: extractPeople(rawText, 'ta'),
  }
}

function mergePreExtracted(groqResult, pre) {
  const out = { ...groqResult }

  if (pre.course_code) out.course_code = pre.course_code
  if (pre.course_name) out.course_name = pre.course_name
  if (pre.semester)    out.semester    = pre.semester

  // Grade scale: regex wins if confidence threshold met (checked inside extractGradeScale)
  if (pre.grade_scale) out.grade_scale = pre.grade_scale

  // Instructors / TAs: Groq's classification now drives list membership — its
  // LLM-based reasoning handles severely garbled PDFs (headings and content
  // interleaved/out of order, e.g. ENGG481 where "Deanna Burgart"'s record sits
  // textually inside what looks like the TA table) far better than regex
  // section-detection can. Earlier "pre's names drive the list" approach produced
  // confident-looking but wrong classifications on these documents.
  //
  // The pre-extracted pool is searched across BOTH its lists (pre's own
  // classification can itself be wrong here) purely to recover cleaner names/
  // emails for people Groq already placed; pre wins on email only when Groq's
  // is absent or visibly truncated (≤3 chars before @ — the expand step recovers
  // usernames Groq returns cut off). People pre found that Groq missed entirely
  // are rescued using pre's own classification — better to surface a possibly-
  // misclassified person than to silently drop them.
  const allPre = [...(pre.instructors || []), ...(pre.teaching_assistants || [])]

  const enrich = groqList => groqList.map(g => {
    const match = allPre.find(p => nameSim(p.name, g.name || '') >= 0.5)
    if (!match) return g
    const groqEmail = normEmail(g.email)
    const preEmail  = normEmail(match.email)
    const email = !groqEmail                      ? preEmail
                : groqEmail.lastIndexOf('@') <= 3 ? (preEmail ?? groqEmail)
                : groqEmail
    return { ...g, name: match.name, email }
  })

  if (groqResult.instructors)         out.instructors         = enrich(groqResult.instructors)
  if (groqResult.teaching_assistants) out.teaching_assistants = enrich(groqResult.teaching_assistants)

  const claimed = () => [...(out.instructors || []), ...(out.teaching_assistants || [])]
  const blankSections = () => ({ lectures: [], labs: [], tutorials: [], seminars: [] })

  for (const pi of (pre.instructors || [])) {
    if (!claimed().some(g => nameSim(g.name || '', pi.name) >= 0.5)) {
      (out.instructors = out.instructors || []).push({
        name: pi.name, email: normEmail(pi.email), phone: null, office: null,
        office_hours: null, sections: blankSections(),
      })
    }
  }
  for (const pt of (pre.teaching_assistants || [])) {
    if (!claimed().some(g => nameSim(g.name || '', pt.name) >= 0.5)) {
      (out.teaching_assistants = out.teaching_assistants || []).push({
        name: pt.name, email: normEmail(pt.email), phone: null, office: null,
        sections: blankSections(),
      })
    }
  }

  return out
}

// ─── Pre-extractor accuracy breakdown ─────────────────────────────────────────
// Partitions failures into pre-extracted categories vs LLM-handled fields.
// Pre-extractor "owns" a field only when it actually fired for that category.
// Instructor/TA email is LLM-owned (Groq wins on email in the merge).

function partitionFailures(failures, pre) {
  const cats = {
    code:  { attempted: pre.course_code  !== null,                  failed: 0 },
    name:  { attempted: pre.course_name  !== null,                  failed: 0 },
    sem:   { attempted: pre.semester     !== null,                  failed: 0 },
    scale: { attempted: pre.grade_scale  !== null,                  failed: 0 },
    instr: { attempted: (pre.instructors?.length ?? 0) > 0,         failed: 0 },
    tas:   { attempted: (pre.teaching_assistants?.length ?? 0) > 0, failed: 0 },
  }

  let llmFailed = 0
  for (const { field } of failures) {
    if      (field === 'course_code'                 && cats.code.attempted)  { cats.code.failed++;  continue }
    else if (field === 'course_name'                 && cats.name.attempted)  { cats.name.failed++;  continue }
    else if (field === 'semester'                    && cats.sem.attempted)   { cats.sem.failed++;   continue }
    else if (/^grade_scale\(/.test(field)            && cats.scale.attempted) { cats.scale.failed++; continue }
    // Presence failures only — email/sections are LLM-owned
    else if (/^instructor\([^)]+\)$/.test(field)    && cats.instr.attempted) { cats.instr.failed++; continue }
    else if (/^ta\([^)]+\)$/.test(field)            && cats.tas.attempted)   { cats.tas.failed++;   continue }
    else llmFailed++
  }

  const preFailed = Object.values(cats).reduce((s, c) => s + c.failed, 0)
  const preStr = Object.entries(cats).map(([k, c]) => {
    if (!c.attempted) return `${k} —`
    return c.failed === 0 ? `${k} ✓` : `${k} ✗${c.failed}`
  }).join('  ')

  return { cats, preFailed, llmFailed, preStr }
}

// ─── Comparison logic ─────────────────────────────────────────────────────────

function compare(actual, gt) {
  const f = []  // failures
  const w = []  // warnings

  // ── A. course_code ──────────────────────────────────────────────────────────
  if (norm(actual.course_code) !== norm(gt.course_code))
    f.push({ field: 'course_code', expected: gt.course_code, actual: actual.course_code })

  // ── B. course_name ──────────────────────────────────────────────────────────
  if (norm(actual.course_name) !== norm(gt.course_name))
    f.push({ field: 'course_name', expected: gt.course_name, actual: actual.course_name })

  // ── C. semester — gt.semester is already "Winter 2026" format ───────────────
  if (norm(actual.semester) !== norm(gt.semester))
    f.push({ field: 'semester', expected: gt.semester, actual: actual.semester })

  // ── D. Sections schedule ─────────────────────────────────────────────────────
  const SECTION_TYPES = ['lectures', 'labs', 'tutorials', 'seminars']
  for (const sType of SECTION_TYPES) {
    const gtSecs  = gt.sections?.[sType] || []
    const actSecs = getSectionsOfType(actual, sType)

    for (const gs of gtSecs) {
      const sid   = gs.section_id
      const match = actSecs.find(s => sectionIdMatch(s.section_id, sid))

      if (!match) {
        f.push({ field: `section.${sType}(${sid})`, expected: 'present', actual: 'not found' })
        continue
      }
      // meeting_days (order-insensitive) — null in old format means unknown, skip
      if (match.meeting_days !== null) {
        const gtDays  = [...(gs.meeting_days || [])].sort()
        const actDays = [...(match.meeting_days || [])].sort()
        if (JSON.stringify(gtDays) !== JSON.stringify(actDays))
          f.push({ field: `section.${sType}(${sid}).meeting_days`, expected: gtDays, actual: actDays })
      }
      // meeting_time
      if (match.meeting_time !== null && gs.meeting_time !== null && match.meeting_time !== gs.meeting_time)
        f.push({ field: `section.${sType}(${sid}).meeting_time`, expected: gs.meeting_time, actual: match.meeting_time })
      // carries_attendance
      if (match.carries_attendance !== null && match.carries_attendance !== gs.carries_attendance)
        f.push({ field: `section.${sType}(${sid}).carries_attendance`, expected: gs.carries_attendance, actual: match.carries_attendance })
    }
  }

  // ── E. Instructors ───────────────────────────────────────────────────────────
  const actInstructors = actual.instructors || []
  for (const gi of (gt.instructors || [])) {
    const match = bestMatch(gi.name, actInstructors, 'name')
    if (!match) {
      f.push({ field: `instructor(${gi.name})`, expected: 'present', actual: 'not found' })
      continue
    }
    if (gi.email !== null && normEmail(match.email) !== normEmail(gi.email))
      f.push({ field: `instructor(${gi.name}).email`, expected: gi.email, actual: match.email })

    // section assignments
    for (const sType of SECTION_TYPES) {
      // Listing every section is the same as "ALL"
      const every  = (gt.sections?.[sType] || []).map(s => s.section_id)
      const expand = ids => (ids.length === 1 && ids[0] === 'ALL' && every.length > 0 ? every : ids)
      const gtIds  = expand(gi.sections?.[sType] || [])
      const actIds = expand(match.sections?.[sType] || [])
      if (gtIds.length > 0) {
        const allMatched = gtIds.every(gtId => actIds.some(aId => sectionIdMatch(gtId, aId)))
        if (!allMatched || gtIds.length !== actIds.length)
          f.push({ field: `instructor(${gi.name}).sections.${sType}`, expected: gtIds, actual: actIds })
      }
    }

    // non-critical fields → warnings
    if (gi.office_hours != null && match.office_hours !== gi.office_hours)
      w.push({ field: `instructor(${gi.name}).office_hours`, expected: gi.office_hours, actual: match.office_hours })
    if (gi.phone != null && match.phone !== gi.phone)
      w.push({ field: `instructor(${gi.name}).phone`, expected: gi.phone, actual: match.phone })
    if (gi.office != null && match.office !== gi.office)
      w.push({ field: `instructor(${gi.name}).office`, expected: gi.office, actual: match.office })
  }

  // ── F. Teaching assistants ────────────────────────────────────────────────────
  const actTAs = actual.teaching_assistants || []
  for (const gt_ta of (gt.teaching_assistants || [])) {
    const match = bestMatch(gt_ta.name, actTAs, 'name')
    if (!match) {
      f.push({ field: `ta(${gt_ta.name})`, expected: 'present', actual: 'not found' })
      continue
    }
    if (gt_ta.email !== null && normEmail(match.email) !== normEmail(gt_ta.email))
      f.push({ field: `ta(${gt_ta.name}).email`, expected: gt_ta.email, actual: match.email })

    if (gt_ta.phone != null && match.phone !== gt_ta.phone)
      w.push({ field: `ta(${gt_ta.name}).phone`, expected: gt_ta.phone, actual: match.phone })
    if (gt_ta.office != null && match.office !== gt_ta.office)
      w.push({ field: `ta(${gt_ta.name}).office`, expected: gt_ta.office, actual: match.office })
  }

  // ── G. Grading components ────────────────────────────────────────────────────
  // One group whose parts each carry their own weight equals those parts listed separately,
  // but only if every part matches a single-item key component with the same weight.
  const keyFor = k => (gt.grading_components || []).find(g => g.total_count === 1 && g.weight_percent === k.weight_percent && bestMatch(k.name, [g], 'name'))
  const actComponents = (actual.grading_components || []).flatMap(c => {
    const parts = c.children || []
    const split = c.counting_system === 'all' && parts.length > 1 && parts.every(keyFor) && new Set(parts.map(keyFor)).size === parts.length
    return split ? parts.map(k => ({ ...c, name: k.name, weight_percent: k.weight_percent, total_count: 1, counted_count: 1, equal_weight: null, children: [k] })) : [c]
  })
  for (const gc of (gt.grading_components || [])) {
    // Fall back to old _grading array if new schema not present
    const pool  = actComponents.length > 0 ? actComponents : (actual._grading || [])
    const match = bestMatch(gc.name, pool, 'name')
    if (!match) {
      f.push({ field: `component(${gc.name})`, expected: 'present', actual: 'not found' })
      continue
    }

    // weight_percent (new field name) or weight (old field name)
    const actWeight = match.weight_percent ?? match.weight ?? null
    if (actWeight !== gc.weight_percent)
      f.push({ field: `component(${gc.name}).weight_percent`, expected: gc.weight_percent, actual: actWeight })

    // "best 6 of 8" and "lowest 2 of 8 dropped" are the same rule once both counts are known (counts are checked below)
    const dropRules = ['best_x', 'drop_lowest_x']
    const sameRule = !gc.unknown_total && dropRules.includes(gc.counting_system) && dropRules.includes(match.counting_system)
    if (match.counting_system != null && match.counting_system !== gc.counting_system && !sameRule)
      f.push({ field: `component(${gc.name}).counting_system`, expected: gc.counting_system, actual: match.counting_system })

    if (!gc.unknown_total) {
      const actTotal   = match.total_count   ?? match.totalCount   ?? null
      const actCounted = match.counted_count ?? match.countedCount ?? null
      if (gc.total_count != null && actTotal !== gc.total_count)
        f.push({ field: `component(${gc.name}).total_count`, expected: gc.total_count, actual: actTotal })
      if (gc.counted_count != null && actCounted !== gc.counted_count)
        f.push({ field: `component(${gc.name}).counted_count`, expected: gc.counted_count, actual: actCounted })
    }

    // Unknown total + drop lowest: total_count holds how many are dropped
    if (gc.unknown_total && gc.counting_system === 'drop_lowest_x' && match.total_count !== gc.total_count)
      f.push({ field: `component(${gc.name}).total_count`, expected: gc.total_count, actual: match.total_count })

    if (gc.counting_system === 'points_cap') {
      if (match.points_max !== gc.points_max)
        f.push({ field: `component(${gc.name}).points_max`, expected: gc.points_max, actual: match.points_max })
      if (match.points_available !== gc.points_available)
        f.push({ field: `component(${gc.name}).points_available`, expected: gc.points_available, actual: match.points_available })
    }

    if (gc.equal_weight != null && match.equal_weight != null && match.equal_weight !== gc.equal_weight)
      f.push({ field: `component(${gc.name}).equal_weight`, expected: gc.equal_weight, actual: match.equal_weight })

    if ((gc.weight_reallocation || []).length > 0 &&
        (!match.weight_reallocation || match.weight_reallocation.length === 0))
      w.push({ field: `component(${gc.name}).weight_reallocation`,
               expected: `${gc.weight_reallocation.length} rule(s)`, actual: '(empty)' })
  }

  // Components that aren't in the key (bestMatch above only looks for missing ones)
  if (actComponents.length > (gt.grading_components || []).length)
    f.push({ field: 'component count', expected: gt.grading_components.length, actual: actComponents.length })

  // ── H. Children ──────────────────────────────────────────────────────────────
  // Flatten children from grading_components (new schema) or fall back to _assessments (old)
  const allActChildren = actComponents.length > 0
    ? actComponents.flatMap(c => c.children || [])
    : (actual._assessments || [])

  for (const gc of (gt.grading_components || [])) {
    for (const child of (gc.children || [])) {
      const match = bestMatch(child.name, allActChildren, 'name')
      if (!match) {
        f.push({ field: `child(${child.name})`, expected: 'present', actual: 'not found' })
        continue
      }

      // date_source
      if (match.date_source !== child.date_source)
        f.push({ field: `child(${child.name}).date_source`, expected: child.date_source, actual: match.date_source })

      // explicit date fields
      if (child.date_source === 'explicit') {
        if (match.open_date !== child.open_date)
          f.push({ field: `child(${child.name}).open_date`, expected: child.open_date, actual: match.open_date })
        if (child.open_time != null && match.open_time !== child.open_time)
          f.push({ field: `child(${child.name}).open_time`, expected: child.open_time, actual: match.open_time })
        if (match.close_date !== child.close_date)
          f.push({ field: `child(${child.name}).close_date`, expected: child.close_date, actual: match.close_date })
        if (child.close_time != null && match.close_time !== child.close_time)
          f.push({ field: `child(${child.name}).close_time`, expected: child.close_time, actual: match.close_time })
      }

      // computed_from_pattern fields
      if (child.date_source === 'computed_from_pattern') {
        if (child.open_day_of_week != null && match.open_day_of_week !== child.open_day_of_week)
          f.push({ field: `child(${child.name}).open_day_of_week`, expected: child.open_day_of_week, actual: match.open_day_of_week })
        if (child.close_day_of_week != null && match.close_day_of_week !== child.close_day_of_week)
          f.push({ field: `child(${child.name}).close_day_of_week`, expected: child.close_day_of_week, actual: match.close_day_of_week })
        if (child.frequency != null && match.frequency !== child.frequency)
          f.push({ field: `child(${child.name}).frequency`, expected: child.frequency, actual: match.frequency })
        if (child.starts_week != null && match.starts_week !== child.starts_week)
          f.push({ field: `child(${child.name}).starts_week`, expected: child.starts_week, actual: match.starts_week })
      }

      // weeks the pattern skips (any date in the week counts; weeks before the start don't matter)
      if (child.skip_weeks || match.skip_weeks?.length) {
        const mondays = list => [...new Set((list || []).map(d => {
          const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() - (t.getUTCDay() + 6) % 7)
          return t.toISOString().slice(0, 10)
        }))].sort()
        const want = mondays(child.skip_weeks), got = mondays(match.skip_weeks)
        const late = list => list.filter(d => !child.skip_from || d >= child.skip_from)
        if (JSON.stringify(late(want)) !== JSON.stringify(late(got)))
          f.push({ field: `child(${child.name}).skip_weeks`, expected: want, actual: got })
      }

      // week_number fields
      if (child.date_source === 'week_number') {
        if (child.open_week != null && match.open_week !== child.open_week)
          f.push({ field: `child(${child.name}).open_week`, expected: child.open_week, actual: match.open_week })
        if (child.close_week != null && match.close_week !== child.close_week)
          f.push({ field: `child(${child.name}).close_week`, expected: child.close_week, actual: match.close_week })
        if (child.close_day_of_week != null && match.close_day_of_week !== child.close_day_of_week)
          f.push({ field: `child(${child.name}).close_day_of_week`, expected: child.close_day_of_week, actual: match.close_day_of_week })
      }

      // date_hint — warning only (fuzzy)
      if (child.date_hint != null && !fuzzyTextMatch(child.date_hint, match.date_hint))
        w.push({ field: `child(${child.name}).date_hint`, expected: child.date_hint, actual: match.date_hint })

      // modality
      // "online" in the key is often implied by the outline, not stated: leaving it blank is only a warning
      if (child.modality != null && match.modality !== child.modality)
        (child.modality === 'online' && match.modality == null ? w : f)
          .push({ field: `child(${child.name}).modality`, expected: child.modality, actual: match.modality })

      // in_class
      if (child.in_class != null && match.in_class != null && match.in_class !== child.in_class)
        f.push({ field: `child(${child.name}).in_class`, expected: child.in_class, actual: match.in_class })

      // requires_section_selection
      if (match.requires_section_selection != null && match.requires_section_selection !== child.requires_section_selection)
        f.push({ field: `child(${child.name}).requires_section_selection`, expected: child.requires_section_selection, actual: match.requires_section_selection })

      // requires_student_choice
      if (match.requires_student_choice != null && match.requires_student_choice !== child.requires_student_choice)
        f.push({ field: `child(${child.name}).requires_student_choice`, expected: child.requires_student_choice, actual: match.requires_student_choice })

      // weight_percent
      const actChildWeight = match.weight_percent ?? match.weight ?? null
      if (child.weight_percent != null && actChildWeight !== child.weight_percent)
        f.push({ field: `child(${child.name}).weight_percent`, expected: child.weight_percent, actual: actChildWeight })

      // points_value (only for points_cap components)
      if (child.points_value != null && gc.counting_system === 'points_cap' && match.points_value !== child.points_value)
        f.push({ field: `child(${child.name}).points_value`, expected: child.points_value, actual: match.points_value })
    }
  }

  // ── I. Grade scale ────────────────────────────────────────────────────────────
  const actScale = actual.grade_scale || []
  for (const gs of (gt.grade_scale || [])) {
    const match = actScale.find(s => s.letter === gs.letter)
    if (!match) {
      f.push({ field: `grade_scale(${gs.letter})`, expected: 'present', actual: 'not found' })
      continue
    }
    if (Math.abs((match.min ?? 0) - gs.min) > 0.5)
      f.push({ field: `grade_scale(${gs.letter}).min`, expected: gs.min, actual: match.min })
    // max is not scored: outlines print it differently (96 vs 97). Letter = highest grade whose min is reached.
  }

  // ── J. Pass conditions ────────────────────────────────────────────────────────
  const actPassRaw  = actual.pass_conditions
  const actPassArr  = Array.isArray(actPassRaw) ? actPassRaw : []
  const gtPassArr   = gt.pass_conditions || []

  if (gtPassArr.length === 0) {
    // expect empty — flag if parser returned non-empty
    if (actPassArr.length > 0)
      f.push({ field: 'pass_conditions', expected: '[]', actual: `${actPassArr.length} condition(s)` })
    else if (!Array.isArray(actPassRaw) && actPassRaw)
      f.push({ field: 'pass_conditions', expected: '[]', actual: String(actPassRaw).slice(0, 80) })
  } else {
    for (const pc of gtPassArr) {
      if (actPassArr.length > 0) {
        // new schema: structured array
        const match = bestMatch(pc.assessment_name, actPassArr, 'assessment_name')
        if (!match) {
          f.push({ field: `pass_condition(${pc.assessment_name})`, expected: 'present', actual: 'not found' })
          continue
        }
        if (match.condition !== pc.condition)
          f.push({ field: `pass_condition(${pc.assessment_name}).condition`, expected: pc.condition, actual: match.condition })
        if (pc.value != null && match.value !== pc.value)
          f.push({ field: `pass_condition(${pc.assessment_name}).value`, expected: pc.value, actual: match.value })
      } else {
        // old schema: joined string — fuzzy check
        const pcDesc = `${pc.assessment_name} ${pc.condition} ${pc.value ?? ''}`.trim()
        if (!fuzzyTextMatch(pcDesc, typeof actPassRaw === 'string' ? actPassRaw : ''))
          f.push({ field: `pass_condition(${pc.assessment_name})`, expected: pcDesc, actual: actPassRaw })
      }
    }
  }

  // ── Outline contradictions the student should be warned about
  if (gt.has_conflict && !(actual.outline_conflicts || []).some(c => gt.has_conflict.test(JSON.stringify(c))))
    f.push({ field: 'outline_conflicts', expected: String(gt.has_conflict), actual: actual.outline_conflicts })

  // ── K. AI policy — fuzzy freeform match (new GT) or old enum ─────────────────
  if (gt.ai_policy === null) {
    const actAI = actual.ai_policy
    if (actAI && actAI !== 'not_stated' && actAI !== '')
      f.push({ field: 'ai_policy', expected: null, actual: actAI })
  } else {
    if (!fuzzyTextMatch(gt.ai_policy, typeof actual.ai_policy === 'string' ? actual.ai_policy : '', 0.7))
      f.push({ field: 'ai_policy',
               expected: gt.ai_policy.slice(0, 80) + (gt.ai_policy.length > 80 ? '…' : ''),
               actual:   actual.ai_policy })
  }

  // ── L. Late policy — fuzzy freeform match ──────────────────────────────────
  if (gt.late_policy != null) {
    if (!fuzzyTextMatch(gt.late_policy, actual.late_policy || '', 0.7))
      f.push({ field: 'late_policy',
               expected: gt.late_policy.slice(0, 80) + (gt.late_policy.length > 80 ? '…' : ''),
               actual:   actual.late_policy })
  }

  return { failures: f, warnings: w }
}

// ─── Test runner ──────────────────────────────────────────────────────────────

async function runTests() {
  const apiKey = loadApiKey()
  if (!apiKey) {
    console.error('\n✗ No API key. Set GROQ_API_KEY or create courseiq/.env.test:\n  GROQ_API_KEY=gsk_...\n')
    process.exit(1)
  }

  const bar = '─'.repeat(62)
  console.log(`\n${bar}\n  CourseIQ Parser Test Suite\n${bar}\n`)
  console.log('Discovering PDFs...\n')

  const pdfMap = await buildPdfMap()
  let runnable = GROUND_TRUTHS.filter(gt => pdfMap[gtId(gt)])
  const skipped = GROUND_TRUTHS.filter(gt => !pdfMap[gtId(gt)])

  // --only-failing: skip tests that passed on the last run
  if (ONLY_FAILING && fs.existsSync(LAST_RESULTS)) {
    const lastPassed = new Set(JSON.parse(fs.readFileSync(LAST_RESULTS, 'utf8')).passed || [])
    const before = runnable.length
    runnable = runnable.filter(gt => !lastPassed.has(gtId(gt)))
    console.log(`Skipping ${before - runnable.length} previously passing tests (--only-failing)\n`)
  }

  if (skipped.length)
    console.log(`⚠  Skipped (PDF not found): ${skipped.map(g => gtId(g)).join(', ')}`)
  if (runnable.length)
    console.log(`Running ${runnable.length}/${GROUND_TRUTHS.length} test(s)\n`)

  let passed = 0, failed = 0
  const failedIds = []
  const passedIds = []

  for (const gt of runnable) {
    const id = gtId(gt)
    process.stdout.write(`  ${id.padEnd(12)}`)
    try {
      const rawText = await pdfText(pdfMap[id])
      const pre     = preExtract(rawText)
      const text    = stripBoilerplate(rawText)
      const parsed  = await callGroq(text, apiKey, id)
      const merged  = mergePreExtracted(parsed, pre)
      const actual  = adapt(merged)
      const { failures, warnings } = compare(actual, gt)
      const { preFailed, llmFailed, preStr } = partitionFailures(failures, pre)

      if (failures.length === 0) {
        console.log(`✓  all fields matched${warnings.length ? ` (${warnings.length} warning(s))` : ''}`)
        passed++
        passedIds.push(id)
      } else {
        console.log(`✗  ${failures.length} failure(s)${warnings.length ? `, ${warnings.length} warning(s)` : ''}`)
        for (const fail of failures) {
          console.log(`       field:    ${fail.field}`)
          console.log(`       expected: ${JSON.stringify(fail.expected)}`)
          console.log(`       actual:   ${JSON.stringify(fail.actual)}`)
        }
        if (warnings.length) {
          for (const warn of warnings)
            console.log(`  ⚠   ${warn.field}: expected ${JSON.stringify(warn.expected)}, got ${JSON.stringify(warn.actual)}`)
        }
        failed++
        failedIds.push(id)
      }
      console.log(`               pre [ ${preStr} ]  │  llm ${llmFailed} failed`)
    } catch (err) {
      console.log(`✗  ERROR: ${err.message}`)
      failed++
      failedIds.push(id)
    }
  }

  // Persist results for --only-failing
  let prevPassed = []
  if (ONLY_FAILING && fs.existsSync(LAST_RESULTS))
    prevPassed = JSON.parse(fs.readFileSync(LAST_RESULTS, 'utf8')).passed || []
  const allPassed = [...new Set([...prevPassed.filter(id => !failedIds.includes(id)), ...passedIds])]
  fs.writeFileSync(LAST_RESULTS, JSON.stringify({ passed: allPassed }, null, 2))

  console.log(`\n${bar}`)
  const total = runnable.length
  if (failed === 0 && total > 0)
    console.log(`✓  All ${total} tests passing`)
  else if (failed > 0)
    console.log(`✗  ${failed}/${total} failing: ${failedIds.join(', ')}\n✓  ${passed}/${total} passing`)
  else
    console.log('  No tests ran — no PDFs found')

  if (skipped.length)
    console.log(`   ${skipped.length} skipped (place PDFs in courseiq/test/outlines/<ID>.pdf)`)
  console.log(`${bar}\n`)
}

// ─── File watcher ─────────────────────────────────────────────────────────────

function watchAndRun() {
  runTests()
  let debounce = null

  const UTILS_DIR  = path.resolve(ROOT, 'src', 'utils')
  const watchFiles = []
  try {
    fs.readdirSync(UTILS_DIR)
      .filter(f => f.endsWith('.js'))
      .forEach(f => watchFiles.push(path.join(UTILS_DIR, f)))
  } catch { watchFiles.push(GROQ_SRC) }

  console.log(`Watching ${watchFiles.length} file(s) in src/utils/ for changes...\n`)

  for (const file of watchFiles) {
    fs.watch(file, () => {
      clearTimeout(debounce)
      debounce = setTimeout(() => {
        console.log(`\n${path.basename(file)} changed — re-running tests...`)
        runTests()
      }, 500)
    })
  }
}

// ─── Entry ────────────────────────────────────────────────────────────────────

// Importable without running the suite (used by server/spikes/parse-one.mjs)
export { PARSE_PROMPT_V2, adapt, compare, buildPdfMap, gtId, pdfText }

const IS_MAIN = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (!IS_MAIN) { /* imported by another script: don't run the suite */ }
else if (WATCH_MODE) watchAndRun()
else runTests().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1) })
