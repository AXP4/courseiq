import { getHolidayList, getHolidaysForYear, isInTermBreak, getDefaultTermBreak } from './holidays'

export const HOLIDAY_COLOR = { bg: '#94A3B8', light: '#F8FAFC', text: '#334155', border: '#CBD5E1' }

const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']

const DAY_TO_IDX = { Sunday: 0, Monday: 1, Tuesday: 2, Wednesday: 3, Thursday: 4, Friday: 5, Saturday: 6 }

const DAY_ABBREV = {
  Sun: 'Sunday', Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday',
  Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday',
}
// Single-letter codes used in university timetables (R = Thursday)
const DAY_SINGLE = {
  M: 'Monday', T: 'Tuesday', W: 'Wednesday', R: 'Thursday',
  F: 'Friday', S: 'Saturday', U: 'Sunday',
}

const DAY_NAMES_FULL = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday']

// UofC section code prefix → type (B = bench/lab, L = lecture, T = tutorial, etc.)
const SECTION_TYPE_BY_PREFIX = { B: 'Lab', L: 'Lecture', T: 'Tutorial', S: 'Seminar', D: 'Discussion' }

function _sectionTypeFromCode(code) {
  if (!code) return null
  return SECTION_TYPE_BY_PREFIX[String(code).toUpperCase()[0]] || null
}

// Returns the expected day of week for a given assessment type, consulting
// selectedSections first, then falling back to all-sections consensus.
function _expectedDayForAssessment(assessmentType, sections, selectedSections) {
  const priority = assessmentType === 'lab'
    ? ['Lab', 'Tutorial']
    : assessmentType === 'quiz'
    ? ['Tutorial', 'Lab']
    : ['Lecture']   // assignments have arbitrary deadlines — only validate against lecture day

  for (const sType of priority) {
    const sec = selectedSections?.[sType]
    if (!sec) continue
    const raw = (Array.isArray(sec.meetingDays) && sec.meetingDays[0]) || sec.days || null
    const day = _normalizeDayOfWeek(raw)
    if (day) return day
  }

  // Consensus: only validate when every section of the relevant type agrees on one day
  for (const sType of priority) {
    const matching = (sections || []).filter(s => _sectionTypeFromCode(s.section) === sType)
    if (!matching.length) continue
    const days = [...new Set(
      matching.flatMap(s =>
        (Array.isArray(s.meetingDays) ? s.meetingDays : [s.meetingDays])
          .map(_normalizeDayOfWeek).filter(Boolean)
      )
    )]
    if (days.length === 1) return days[0]
  }

  return null
}

// Checks each explicit-date lab/assignment/quiz open_date against the expected
// day of week derived from the course's timetable. Flags mismatches with
// dayMismatch:true so the calendar and schedule list can warn the student.
export function validateExplicitDateDays(course, semester) {
  if (!course.assessments) return course

  // First pass: flag open dates that fall on an unexpected day of week
  const firstPass = course.assessments.map(a => {
    if (a.date_source !== 'explicit' || !a.open_date) return a
    if (a.type !== 'lab' && a.type !== 'assignment' && a.type !== 'quiz') return a

    const expectedDay = _expectedDayForAssessment(a.type, course.sections, course.selectedSections)
    if (!expectedDay) return a

    const expectedIdx = DAY_TO_IDX[expectedDay]
    if (expectedIdx === undefined) return a

    const d = new Date(a.open_date + 'T12:00:00')
    if (isNaN(d.getTime())) return a

    const actualIdx = d.getDay()
    if (actualIdx === expectedIdx) {
      if (!a.dayMismatch) return a
      const { dayMismatch: _dm, dayMismatchNote: _n, ...rest } = a
      return rest
    }

    return {
      ...a,
      dayMismatch: true,
      dayMismatchNote: `${a.open_date} falls on a ${DAY_NAMES_FULL[actualIdx]} — expected ${expectedDay}. Verify with D2L.`,
    }
  })

  // Second pass: cascade dayMismatch flag to derived close dates.
  const flaggedOpenDates = new Map()
  for (const a of firstPass) {
    if (a.dayMismatch && a.open_date) flaggedOpenDates.set(a.open_date, a)
  }

  const afterCascade = flaggedOpenDates.size === 0 ? firstPass : firstPass.map(a => {
    if (!a.close_date_derived || !a.close_date) return a
    const d = new Date(a.close_date + 'T12:00:00')
    d.setDate(d.getDate() + 1)
    const nextOpenStr = toDateKey(d)
    const source = flaggedOpenDates.get(nextOpenStr)
    if (!source || source.type !== a.type) return a
    return {
      ...a,
      closeDayMismatch: true,
      closeDayMismatchNote: `Due date derived from ${source.name} (${source.open_date}, ${DAY_NAMES_FULL[new Date(source.open_date + 'T12:00:00').getDay()]}) which falls on an unexpected day — verify with D2L.`,
    }
  })

  // Third pass: flag explicit dates that fall inside a term break or on a stat holiday.
  const holYear  = semester?.year ?? new Date().getFullYear()
  const holSet   = getHolidaysForYear(holYear)
  const holNames = new Map(getHolidayList(holYear).map(h => [h.date, h.name]))

  const fmtSh = (d) => { const dt = new Date(d + 'T12:00:00'); return `${MONTHS[dt.getMonth()]} ${dt.getDate()}` }

  const whichBreak = (dateStr) => {
    if (!dateStr) return null
    if (isInTermBreak(dateStr, semester?.termBreakStart, semester?.termBreakEnd))
      return `term break (${fmtSh(semester.termBreakStart)}–${fmtSh(semester.termBreakEnd)})`
    if (holSet.has(dateStr)) return holNames.get(dateStr) || 'a statutory holiday'
    return null
  }

  const assessments = afterCascade.map(a => {
    if (a.date_source !== 'explicit') {
      if (!a.breakMismatch && !a.closeBreakMismatch) return a
      const { breakMismatch: _a, breakMismatchNote: _b, closeBreakMismatch: _c, closeBreakMismatchNote: _d, ...rest } = a
      return rest
    }
    const ob = whichBreak(a.open_date)
    const cb = a.close_date && a.close_date !== a.open_date ? whichBreak(a.close_date) : null
    if (!ob && !cb && !a.breakMismatch && !a.closeBreakMismatch) return a
    const next = { ...a }
    const openVerb  = a.in_class ? 'Scheduled during' : 'Opens during'
    const closeVerb = a.in_class ? 'Scheduled during' : 'Due during'
    if (ob)  { next.breakMismatch = true;      next.breakMismatchNote = `${openVerb} ${ob} — unusual but may be intentional. Verify with D2L.` }
    else     { delete next.breakMismatch;       delete next.breakMismatchNote }
    if (cb)  { next.closeBreakMismatch = true;  next.closeBreakMismatchNote = `${closeVerb} ${cb} — unusual but may be intentional. Verify with D2L.` }
    else     { delete next.closeBreakMismatch;  delete next.closeBreakMismatchNote }
    return next
  })

  return { ...course, assessments }
}

function _normalizeDayOfWeek(s) {
  if (!s) return null
  const t = s.trim()
  if (DAY_TO_IDX[t] !== undefined) return t
  const byAbbrev = DAY_ABBREV[t.slice(0, 3)]
  if (byAbbrev) return byAbbrev
  return DAY_SINGLE[t.toUpperCase()] || null
}

// Finds the day of week from the selected section for a section-dependent assessment.
// Priority order differs by assessment type so lab reports use the Lab section, etc.
function _resolveAssessmentSectionDay(a, selectedSections) {
  const priority = a.type === 'lab'
    ? ['Lab', 'Tutorial', 'Section']
    : a.type === 'quiz'
    ? ['Tutorial', 'Lab', 'Section']
    : ['Lab', 'Tutorial', 'Seminar', 'Section', 'Lecture']

  for (const sType of priority) {
    const sec = selectedSections[sType]
    if (!sec) continue
    const raw = (Array.isArray(sec.meetingDays) && sec.meetingDays[0]) || sec.days || null
    const day = _normalizeDayOfWeek(raw)
    if (day) return day
  }
  return null
}

function getMonday(date) {
  const d = new Date(date)
  d.setHours(0, 0, 0, 0)
  const day = d.getDay()
  const diff = day === 0 ? -6 : 1 - day
  d.setDate(d.getDate() + diff)
  return d
}

function firstMondayOnOrAfter(year, month, minDay) {
  const d = new Date(year, month, minDay, 0, 0, 0, 0)
  const day = d.getDay()
  if (day !== 1) d.setDate(d.getDate() + (day === 0 ? 1 : 8 - day))
  return d
}

// Normalizes all meetingDays entries in a course's sections[] from abbreviations
// (M, T, W, R, F, Mon, Tue…) to full English day names. Runs at save time so
// display and scheduling always see consistent values regardless of what the parser returned.
export function normalizeCourseSchedule(course) {
  if (!course.sections) return course
  const sections = course.sections.map(sec => ({
    ...sec,
    meetingDays: Array.isArray(sec.meetingDays)
      ? sec.meetingDays.map(d => _normalizeDayOfWeek(d) || d)
      : sec.meetingDays,
  }))
  // Also normalize inside selectedSections if present
  const selectedSections = course.selectedSections
    ? Object.fromEntries(
        Object.entries(course.selectedSections).map(([type, sec]) => [
          type,
          sec ? {
            ...sec,
            meetingDays: Array.isArray(sec.meetingDays)
              ? sec.meetingDays.map(d => _normalizeDayOfWeek(d) || d)
              : sec.meetingDays,
          } : sec,
        ])
      )
    : course.selectedSections
  return { ...course, sections, selectedSections }
}

export function toDateKey(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

// Returns estimated UofC start/end dates (legacy — used as fallback).
export function getSemesterDates(season, year) {
  const s = getSemesterDefaultSchedule(season, year)
  return { startDate: s.firstDayOfClasses, endDate: s.endOfExams }
}

// Returns all 4 UofC schedule dates for a given season+year.
// Pre-filled from typical UofC patterns — user should verify on the UofC academic calendar.
export function getSemesterDefaultSchedule(season, year) {
  switch (season) {
    case 'Winter':
      return {
        firstDayOfClasses: toDateKey(firstMondayOnOrAfter(year, 0, 12)),
        lastDayOfClasses:  toDateKey(new Date(year, 3, 8)),
        startOfExams:      toDateKey(new Date(year, 3, 14)),
        endOfExams:        toDateKey(new Date(year, 3, 25)),
        ...getDefaultTermBreak('Winter', year),
      }
    case 'Spring':
      return {
        firstDayOfClasses: toDateKey(firstMondayOnOrAfter(year, 4, 4)),
        lastDayOfClasses:  toDateKey(new Date(year, 5, 15)),
        startOfExams:      toDateKey(new Date(year, 5, 17)),
        endOfExams:        toDateKey(new Date(year, 5, 20)),
      }
    case 'Summer':
      return {
        firstDayOfClasses: toDateKey(firstMondayOnOrAfter(year, 5, 29)),
        lastDayOfClasses:  toDateKey(new Date(year, 7, 12)),
        startOfExams:      toDateKey(new Date(year, 7, 14)),
        endOfExams:        toDateKey(new Date(year, 7, 18)),
      }
    case 'Fall':
    default:
      return {
        firstDayOfClasses: toDateKey(firstMondayOnOrAfter(year, 8, 4)),
        lastDayOfClasses:  toDateKey(new Date(year, 10, 28)),
        startOfExams:      toDateKey(new Date(year, 11, 8)),
        endOfExams:        toDateKey(new Date(year, 11, 19)),
        ...getDefaultTermBreak('Fall', year),
      }
  }
}

// Returns every Mon–Sun week from semester start to end, numbered from 1.
// Accepts both new format (firstDayOfClasses / endOfExams) and legacy (startDate / endDate).
export function getSemesterWeeks(semester) {
  if (!semester) return []

  let startDateStr, endDateStr
  if (semester.firstDayOfClasses) {
    startDateStr = semester.firstDayOfClasses
    endDateStr   = semester.endOfExams || semester.lastDayOfClasses
  } else if (semester.startDate && semester.endDate) {
    startDateStr = semester.startDate
    endDateStr   = semester.endDate
  } else {
    const d = getSemesterDefaultSchedule(semester.season, semester.year)
    startDateStr = d.firstDayOfClasses
    endDateStr   = d.endOfExams
  }

  const start = getMonday(new Date(startDateStr + 'T12:00:00'))
  const end   = new Date(endDateStr + 'T12:00:00')

  const weeks = []
  const cur = new Date(start)
  let num = 1
  while (cur <= end) {
    const monday = new Date(cur)
    const sunday = new Date(cur)
    sunday.setDate(sunday.getDate() + 6)
    weeks.push({ num, start: monday, end: sunday })
    cur.setDate(cur.getDate() + 7)
    num++
  }
  return weeks
}

// Groups weeks by calendar month (using the Monday's month).
export function groupWeeksByMonth(weeks) {
  const map = new Map()
  weeks.forEach(week => {
    const key = `${week.start.getFullYear()}-${week.start.getMonth()}`
    if (!map.has(key)) {
      map.set(key, {
        key,
        label: MONTHS[week.start.getMonth()],
        month: week.start.getMonth(),
        year:  week.start.getFullYear(),
        weeks: [],
      })
    }
    map.get(key).weeks.push(week)
  })
  return Array.from(map.values())
}

// ─── Pattern date computation ────────────────────────────────────────────────

function _dateForDayOfWeek(weekMondayDate, dayName) {
  const idx = DAY_TO_IDX[dayName]
  if (idx === undefined) return null
  const d = new Date(weekMondayDate)
  // Monday offset: Monday=0, Tuesday=1, ..., Sunday=6
  const offset = (idx - 1 + 7) % 7
  d.setDate(d.getDate() + offset)
  return d
}

// Collects explicit midterm-exam dates so lab instances can be rescheduled off
// of them — a university timetable never schedules a regular lab on a midterm day.
// Finals are excluded: they sit in the registrar's exam period, after the last
// day of classes, where labs are already capped from running (see lastDayOfClasses).
function _midtermExamDates(assessments) {
  const dates = new Set()
  for (const a of assessments || []) {
    if (a.type !== 'exam' || a.date_source !== 'explicit') continue
    if (!/midterm/i.test(a.name || '')) continue
    if (a.open_date)  dates.add(a.open_date)
    if (a.close_date) dates.add(a.close_date)
  }
  return dates
}

// semCtx: { holidays: Set<string>, termBreakStart: string|null, termBreakEnd: string|null,
//           examDates: Set<string>, lastDayOfClasses: string|null }
function _generateInstances(a, firstDayOfClassesStr, semCtx) {
  const semStart  = new Date(firstDayOfClassesStr + 'T12:00:00')
  const semMonday = getMonday(semStart)

  const startsWeek    = Math.max(1, a.starts_week || 1) - 1  // 0-indexed
  const weekIncrement = a.frequency === 'biweekly' ? 2 : 1
  const targetCount   = a.totalCount || 16

  const holidays   = semCtx?.holidays   || new Set()
  const breakStart = semCtx?.termBreakStart || null
  const breakEnd   = semCtx?.termBreakEnd   || null
  const examDates  = semCtx?.examDates  || new Set()
  const lastDayOfClasses = semCtx?.lastDayOfClasses || null

  const instances  = []
  let   weekOffset = startsWeek
  const maxSearch  = targetCount * 10  // safety cap prevents infinite loop

  for (let search = 0; instances.length < targetCount && search < maxSearch; search++) {
    const weekMonday = new Date(semMonday)
    weekMonday.setDate(semMonday.getDate() + weekOffset * 7)
    weekOffset += weekIncrement
    if (a.skip_weeks?.includes(toDateKey(weekMonday))) continue // the outline says: not this week

    let openDate  = null
    let closeDate = null

    if (a.open_day_of_week) {
      const d = _dateForDayOfWeek(weekMonday, a.open_day_of_week)
      if (d) openDate = toDateKey(d)
    }

    if (a.close_day_of_week) {
      const base      = openDate ? new Date(openDate + 'T12:00:00') : new Date(weekMonday)
      const baseIdx   = base.getDay()
      const targetIdx = DAY_TO_IDX[a.close_day_of_week]
      if (targetIdx !== undefined) {
        let diff = (targetIdx - baseIdx + 7) % 7
        // Same day name as the open date is never "due same day" — that would be
        // a redundant thing to state (you'd just omit close_day_of_week and let it
        // fall back to open_date). It means "due the following [day]" — e.g. a lab
        // report opened at Thursday's session, due the Thursday before next week's.
        if (diff === 0 && a.open_day_of_week && a.close_day_of_week === a.open_day_of_week) diff = 7
        const d = new Date(base)
        d.setDate(d.getDate() + diff)
        closeDate = toDateKey(d)
      }
    }

    if (!openDate && !closeDate) break  // no day configured — abort

    // The "occurrence" that matters for rescheduling/capping is the day the item
    // actually happens — for an in-person lab that's the session itself
    // (open_date), even though its report may be due a week later (close_date).
    // Falls back to close_date for submission-only patterns with no open day
    // (e.g. MOCK_COURSE's "Lab Report": open_day_of_week: null).
    const primaryDate = openDate || closeDate

    // Recurring pattern-based items only ever belong within the semester's class
    // period — once a generated occurrence would land after the last day of
    // classes, every later week will too, so stop generating entirely (its
    // close_date may legitimately fall a little later, e.g. during exam week).
    if (lastDayOfClasses && primaryDate > lastDayOfClasses) break

    // For in-person labs only: skip dates that fall on a holiday, inside the term
    // break, or on a day a midterm is scheduled — the occurrence count is
    // preserved, it just shifts to the next available week. Assignments, quizzes,
    // and other assessment types are never skipped here; their dates come from
    // the outline and should not be moved automatically.
    if (a.type === 'lab' && (
      holidays.has(primaryDate) ||
      isInTermBreak(primaryDate, breakStart, breakEnd) ||
      examDates.has(primaryDate)
    )) {
      continue
    }

    // Strip any trailing number from the name before appending the instance counter.
    // Prevents double-numbering (e.g. "Lab Exercise 1" with totalCount:10 producing
    // "Lab Exercise 1 1", "Lab Exercise 1 2") when the parser pre-numbered the base name.
    const baseName = targetCount > 1 ? a.name.replace(/\s+\d+$/, '') : a.name
    const label = targetCount > 1 ? `${baseName} ${instances.length + 1}` : a.name
    instances.push({
      ...a,
      name:                 label,
      open_date:            openDate,
      close_date:           closeDate || openDate,
      needs_semester_start: false,
      awaiting_section:     false,
      _computed:            true,
    })
  }

  return instances
}

// Given a "week of [anchorDate]" reference and the student's chosen day of week,
// returns the specific date of that day within the Mon–Sun week containing anchorDate.
function _resolveWeekAnchorDate(anchorDateStr, dayName) {
  const anchor = new Date(anchorDateStr + 'T12:00:00')
  if (isNaN(anchor.getTime())) return null
  const targetIdx = DAY_TO_IDX[dayName]
  if (targetIdx === undefined) return null
  // Find Monday of the week containing anchor
  const anchorDay = anchor.getDay() // 0=Sun, 1=Mon, ...
  const mondayOffset = anchorDay === 0 ? -6 : 1 - anchorDay
  const monday = new Date(anchor)
  monday.setDate(anchor.getDate() + mondayOffset)
  // Offset from Monday: Mon=0, Tue=1, ..., Sun=6
  const offsetFromMonday = targetIdx === 0 ? 6 : targetIdx - 1
  const result = new Date(monday)
  result.setDate(monday.getDate() + offsetFromMonday)
  return toDateKey(result)
}

// Expands a course's pattern-based assessments into concrete dated entries.
// For section-dependent assessments, the day of week is resolved from the
// course's selectedSections map. If a required section isn't chosen yet the
// assessment is kept with awaiting_section:true so callers can prompt the user.
// Pass the full semester object so the lab-rescheduling rules work correctly:
// labs are pushed to the next available week off of holidays, the term break,
// and midterm-exam days, and generation stops entirely once a date would land
// after lastDayOfClasses (recurring items never spill into the exam period).
// Call this after any change to firstDayOfClasses, selectedSections, or semester dates.
export function resolveAssessmentDates(course, firstDayOfClasses, semester) {
  if (!firstDayOfClasses || !course.assessments) return course
  const selectedSections = course.selectedSections || {}

  // Build semester context used by _generateInstances for skip logic
  const semYear = semester?.year
    ?? new Date(firstDayOfClasses + 'T12:00:00').getFullYear()
  const semCtx = {
    holidays:         getHolidaysForYear(semYear),
    termBreakStart:   semester?.termBreakStart || null,
    termBreakEnd:     semester?.termBreakEnd   || null,
    examDates:        _midtermExamDates(course.assessments),
    lastDayOfClasses: semester?.lastDayOfClasses || null,
  }

  const assessments = course.assessments.flatMap(a => {
    // Week-anchor quizzes: "week of [date]" in registered lab/tutorial.
    // Resolved to a specific date once the student has selected their section.
    if (a.week_anchor_date && a.requires_section_selection) {
      const day = _resolveAssessmentSectionDay(a, selectedSections)
      if (!day) return [{ ...a, awaiting_section: true }]
      const resolved = _resolveWeekAnchorDate(a.week_anchor_date, day)
      if (!resolved) return [{ ...a, awaiting_section: true }]
      // Derive session start time from the selected section when Gemini didn't set it
      let openTime = a.open_time
      if (!openTime) {
        const sec = selectedSections?.Lab ?? selectedSections?.Tutorial ?? selectedSections?.Lecture
        if (sec?.meetingTime) {
          const start = sec.meetingTime.split('-')[0].trim()
          if (start) openTime = start
        }
      }
      // Week-anchor dates: the week was stated in the PDF, the specific day was derived
      // by us. If it lands on a holiday we warn (like explicit dates) rather than skip
      // to the following week — skipping would move outside the PDF-stated week.
      // validateExplicitDateDays handles the holiday warning automatically since
      // we set date_source: "explicit" below.
      return [{
        ...a,
        open_date:            resolved,
        close_date:           resolved,
        open_time:            openTime || null,
        date_source:          'explicit',
        needs_semester_start: false,
        awaiting_section:     false,
        _computed:            true,
      }]
    }

    if (!a.needs_semester_start || a.date_source !== 'computed_from_pattern') return [a]

    let aToGenerate = a
    if (a.requires_section_selection && !a.open_day_of_week) {
      const day = _resolveAssessmentSectionDay(a, selectedSections)
      if (!day) {
        // Keep needs_semester_start:true so re-resolution works after section pick
        return [{ ...a, awaiting_section: true }]
      }
      aToGenerate = {
        ...a,
        open_day_of_week:  day,
        close_day_of_week: a.close_day_of_week || day,
        awaiting_section:  false,
      }
    }

    // If the outline explicitly states the first session date, derive the anchor
    // week from it automatically — no user input needed.
    if (aToGenerate.first_occurrence_date && !aToGenerate._userAnchorWeek) {
      const anchorWeek = dateToSemesterWeek(aToGenerate.first_occurrence_date, firstDayOfClasses)
      aToGenerate = { ...aToGenerate, _userAnchorWeek: anchorWeek }
    }

    // Non-section-dependent pattern with a known day but no confirmed start:
    // if the outline explicitly named the starting week, trust it and generate.
    // Otherwise keep in Unscheduled until the student confirms the first date —
    // auto-generating from semester start is unreliable when the cadence is unknown.
    if (!aToGenerate.requires_section_selection && aToGenerate.open_day_of_week && !aToGenerate._userAnchorWeek) {
      if (aToGenerate.starts_week_explicit && aToGenerate.starts_week > 0) {
        // Outline explicitly stated the week — schedule directly, mark as estimated
        aToGenerate = { ...aToGenerate, _estimated: true }
      } else {
        return [{ ...a, awaiting_user_anchor: true }]
      }
    }

    // Student provided an anchor week — use it as the authoritative starts_week.
    // Mark generated instances _estimated so the UI can show a "verify on D2L" note.
    if (aToGenerate._userAnchorWeek) {
      aToGenerate = { ...aToGenerate, starts_week: aToGenerate._userAnchorWeek, _estimated: true }
    }

    // For lab pattern assessments, derive open_time (session start) and — when not
    // already set — close_time (session end, for labs due "at end of lab time") from
    // the selected section's meetingTime. Gemini often misses these since the times
    // live in sections[], not in the assessment text.
    if (aToGenerate.type === 'lab') {
      const labSec = selectedSections?.Lab ?? selectedSections?.Tutorial
      if (labSec?.meetingTime) {
        const parts = labSec.meetingTime.split('-')
        const sessionStart = parts[0]?.trim()
        const sessionEnd   = parts[1]?.trim()
        if (sessionStart && !aToGenerate.open_time)
          aToGenerate = { ...aToGenerate, open_time: sessionStart }
        if (sessionEnd && !aToGenerate.close_time && !aToGenerate.close_day_of_week)
          aToGenerate = { ...aToGenerate, close_time: sessionEnd }
      }
    }

    const instances = _generateInstances(aToGenerate, firstDayOfClasses, semCtx)
    return instances.length > 0 ? instances : [aToGenerate]
  })
  return { ...course, assessments }
}

// ─── Calendar event adapter ──────────────────────────────────────────────────

// Converts a course's assessments (new schema) or events (old schema) into
// calendar-renderable event objects. TBD assessments are excluded here —
// use getUnscheduledAssessments() to get those separately.
export function getCourseCalendarEvents(course) {
  if (course.assessments && course.assessments.length > 0) {
    return course.assessments.flatMap(a => {
      // Skip assessments that are still waiting for semester start or have unknown dates
      if (a.needs_semester_start || a.date_source === 'unknown') return []
      if (!a.open_date && !a.close_date) return []

      const entries = []
      const sameDay = a.open_date && a.open_date === a.close_date
      // When both a session time and a submission time exist on the same day
      // (e.g. lab at 11:00 AM, submit by 11:55 PM), show two separate events
      // instead of collapsing into one — the times represent genuinely different actions.
      const splitSameDay = sameDay && a.open_time && a.close_time && a.open_time !== a.close_time

      // Skip open-date event when the date is only an upper bound (not confirmed)
      if (a.open_date && (!sameDay || splitSameDay) && a.open_date_qualifier !== 'upper_bound') {
        entries.push({
          title:            a.name,
          date:             a.open_date,
          time:             a.open_time || null,
          type:             a.type || 'other',
          inClass:          !!a.in_class,
          isOpenDate:       true,
          isDueDate:        false,
          isComputed:       !!a._computed,
          isEstimated:      !!a._estimated,
          conditional:      !!a.conditional,
          dayMismatch:      !!a.dayMismatch,
          dayMismatchNote:  a.dayMismatchNote || null,
          breakMismatch:    !!a.breakMismatch,
          breakMismatchNote: a.breakMismatchNote || null,
        })
      }
      if (a.close_date) {
        entries.push({
          title:            a.name,
          date:             a.close_date,
          time:             (sameDay && !splitSameDay) ? (a.close_time || a.open_time || null) : (a.close_time || null),
          type:             a.type || 'other',
          inClass:          !!a.in_class,
          isOpenDate:       sameDay && !splitSameDay,
          isDueDate:        true,
          isComputed:       !!a._computed,
          isEstimated:      !!a._estimated,
          conditional:      !!a.conditional,
          closeIsRelative:  !!a.close_date_derived,
          openUpperBound:   (a.open_date_qualifier === 'upper_bound' && a.open_date) ? a.open_date : null,
          dayMismatch:      sameDay ? !!a.dayMismatch      : !!a.closeDayMismatch,
          dayMismatchNote:  sameDay ? (a.dayMismatchNote   || null) : (a.closeDayMismatchNote   || null),
          breakMismatch:    sameDay ? !!a.breakMismatch    : !!a.closeBreakMismatch,
          breakMismatchNote: sameDay ? (a.breakMismatchNote || null) : (a.closeBreakMismatchNote || null),
        })
      }
      return entries
    })
  }
  return course.events || []
}

// Returns assessments that have no concrete dates — needs_semester_start still
// pending, date_source === 'unknown', or simply missing close_date.
export function getUnscheduledAssessments(courses) {
  const result = []
  courses.forEach(course => {
    if (!course.assessments) return
    course.assessments.forEach(a => {
      const base = { ...a, courseId: course.id, courseCode: course.courseCode, courseColor: course.color }

      // Bounded open date ("no later than X"):
      // If there's no confirmed close_date either, the whole assessment is floating → Unscheduled.
      // If a confirmed close_date exists, the due date is already on the calendar — skip Unscheduled
      // and let the note on the due-date event carry the "opens by X" message instead.
      if (a.open_date_qualifier === 'upper_bound') {
        if (!a.close_date) result.push({ ...base, awaiting_actual_date: true })
        return
      }

      // Last assessment in a relative-close-date sequence has no close_date — student fills it in
      if (a.close_date_derived && !a.close_date && a.open_date) {
        result.push({ ...base, awaiting_close_date: true, _sourceName: a.name })
        return
      }

      if (a.awaiting_section || a.needs_semester_start || a.date_source === 'unknown' || (!a.open_date && !a.close_date)) {
        result.push(base)
      }
    })
  })
  return result
}

export function getEventsForWeek(courses, weekStart, weekEnd) {
  const byDay = {}
  const end = new Date(weekEnd)
  end.setHours(23, 59, 59, 999)

  courses.forEach(course => {
    getCourseCalendarEvents(course).forEach(event => {
      if (!event.date) return
      const d = new Date(event.date + 'T12:00:00')
      if (isNaN(d.getTime()) || d < weekStart || d > end) return
      const key = event.date
      if (!byDay[key]) byDay[key] = []
      byDay[key].push({
        ...event,
        courseId:    course.id,
        courseCode:  course.courseCode,
        courseColor: course.color,
      })
    })
  })
  return byDay
}

export function getHolidayEventsForWeek(year, weekStart, weekEnd) {
  const byDay = {}
  const end   = new Date(weekEnd)
  end.setHours(23, 59, 59, 999)

  getHolidayList(year).forEach(({ name, date }) => {
    const d = new Date(date + 'T12:00:00')
    if (isNaN(d.getTime()) || d < weekStart || d > end) return
    if (!byDay[date]) byDay[date] = []
    byDay[date].push({
      title:       name,
      date,
      type:        'holiday',
      isHoliday:   true,
      isOpenDate:  false,
      isDueDate:   false,
      isComputed:  false,
      conditional: false,
      courseCode:  '',
      courseColor: HOLIDAY_COLOR,
    })
  })
  return byDay
}

export function getDaysInWeek(weekStart) {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart)
    d.setDate(d.getDate() + i)
    return d
  })
}

export function formatDateRange(start, end) {
  return `${MONTHS[start.getMonth()]} ${start.getDate()} – ${MONTHS[end.getMonth()]} ${end.getDate()}`
}

// Converts a calendar date to a 1-indexed semester week number.
// Week 1 = the week containing firstDayOfClasses.
export function dateToSemesterWeek(dateStr, firstDayOfClassesStr) {
  const date   = new Date(dateStr + 'T12:00:00')
  const start  = new Date(firstDayOfClassesStr + 'T12:00:00')
  const monday = getMonday(start)
  const diffDays = Math.floor((date - monday) / (1000 * 60 * 60 * 24))
  return Math.max(1, Math.floor(diffDays / 7) + 1)
}
