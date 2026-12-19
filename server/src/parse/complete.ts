// Everything that is arithmetic or a lookup. Claude only reports what the outline says (D50).
import type { Child, Course } from './schema.ts'

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const
const allChildren = (course: Course) => course.grading_components.flatMap(c => c.children)
const toUtc = (date: string) => new Date(`${date}T00:00:00Z`)
const weekdayOf = (date: string) => DAYS[toUtc(date).getUTCDay()]
const addDays = (date: string, days: number) => {
  const d = toUtc(date)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export const mondayOf = (date: string) => addDays(date, -((toUtc(date).getUTCDay() + 6) % 7))
const weekOf = (date: string, week1: string) => Math.floor((Date.parse(date) - Date.parse(week1)) / (7 * 864e5)) + 1

// Classes usually start in the week of these dates. Only used until the admin has entered the semester.
const USUAL_START: Record<string, string> = { Winter: '01-12', Spring: '05-04', Summer: '07-01', Fall: '09-01' }
export function usualWeek1(semester: string | null): string | null {
  const [, season, year] = /^(Winter|Spring|Summer|Fall) (\d{4})$/.exec(semester ?? '') ?? []
  return season ? mondayOf(`${year}-${USUAL_START[season]}`) : null
}

// Outlines sometimes list ungraded practice work
function dropUngraded(course: Course) {
  course.grading_components = course.grading_components.filter(c => c.weight_percent !== 0)
}

// Some outlines leave the F row out of the scale
function addF({ grade_scale: scale }: Course) {
  const mins = scale.map(g => g.min).filter(m => m !== null)
  if (mins.length && !scale.some(g => g.letter === 'F')) scale.push({ letter: 'F', min: 0, max: Math.min(...mins) })
}

// The outline printed a weight per item but no total
function fillComponentWeights(course: Course) {
  for (const c of course.grading_components)
    if (c.weight_percent === null && c.counting_system === 'all' && c.children.length && c.children.every(k => k.weight_percent !== null && !k.requires_student_choice))
      c.weight_percent = c.children.reduce((sum, k) => sum + k.weight_percent!, 0)
}

// Claude copies "8 labs" and "lowest 2 dropped"; we subtract.
function fillCounts(course: Course) {
  for (const c of course.grading_components) {
    if (c.counting_system === 'drop_lowest_x' && c.dropped_count !== null) {
      if (c.total_count === null) Object.assign(c, { unknown_total: true, total_count: c.dropped_count, counted_count: 0 }) // schema: total_count holds the drop count
      else if (!c.unknown_total) c.counted_count = c.total_count - c.dropped_count
    }
    if (c.counting_system === 'all') c.counted_count ??= c.total_count
  }
}

// Claude copies any date in a skipped week; the schema stores that week's Monday.
function fillSkippedWeeks(course: Course) {
  for (const child of allChildren(course)) child.skip_weeks = [...new Set(child.skip_weeks.map(mondayOf))].sort()
}

// The outline said "during the lecture": look the time up, but only if exactly one such section meets that day.
function fillClassTimes(course: Course) {
  for (const child of allChildren(course)) {
    if (!child.during) continue
    if (child.during === 'lab') child.modality = 'in_person'
    else if (child.date_source === 'explicit' && child.open_date && !child.close_date) child.close_date = child.open_date // a test on one day
    if (child.open_time) continue
    const day = child.open_date ? weekdayOf(child.open_date) : child.open_day_of_week
    const matches = course.sections[`${child.during}s`].filter(s => s.meeting_time && s.meeting_days.some(d => d === day))
    const [, start, end] = (matches.length === 1 && /^(\d\d:\d\d)-(\d\d:\d\d)$/.exec(matches[0].meeting_time!)) || []
    if (!start) continue
    child.open_time = start
    if (child.open_date && child.close_date === child.open_date && !child.close_time && !child.duration_minutes) child.close_time = end
  }
}

// Claude copies the stated length; we work out when it ends.
function fillEndTimes(course: Course) {
  for (const child of allChildren(course)) {
    if (!child.open_date || !child.open_time || child.close_time || !child.duration_minutes || child.modality === 'online') continue
    const [h, m] = child.open_time.split(':').map(Number)
    const end = h * 60 + m + child.duration_minutes
    if (end >= 24 * 60) continue
    child.close_date = child.open_date
    child.close_time = `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`
  }
}

// "Due the day before the next one"
function fillRelativeDueDates(course: Course) {
  for (const { children } of course.grading_components)
    children.forEach((child, i) => {
      const next = children[i + 1]?.open_date
      if (child.due_days_before_next && !child.close_date && next) child.close_date = addDays(next, -child.due_days_before_next)
    })
}

// With one section per type there is nothing to choose, and a weekly lab's day is the lab section's day.
function fillFromTimetable(course: Course) {
  const { sections } = course
  const labDays = sections.labs.length === 1 ? sections.labs[0].meeting_days : []
  const noChoice = Object.values(sections).every(list => list.length <= 1)
  for (const child of allChildren(course)) {
    if (noChoice || (child.date_source === 'explicit' && child.open_date)) child.requires_section_selection = false
    if (child.date_source !== 'computed_from_pattern') continue
    if (/\blabs?\b/i.test(child.name) && labDays.length === 1 && !child.open_day_of_week && !child.close_day_of_week) child.open_day_of_week = labDays[0]
    if (child.due_days_before_next && child.frequency === 'weekly' && child.open_day_of_week && !child.close_day_of_week)
      child.close_day_of_week = DAYS[(((DAYS.indexOf(child.open_day_of_week) - child.due_days_before_next) % 7) + 7) % 7]
  }
}

// Equal shares, and the week number of "first lab on DATE"
function fillWeightsAndWeeks(course: Course, week1: string | null) {
  for (const c of course.grading_components)
    for (const child of c.children) {
      if (child.weight_percent === null && c.equal_weight && c.weight_percent !== null && c.counted_count && c.children.length === c.total_count)
        child.weight_percent = c.weight_percent / c.counted_count
      if (!week1 || child.date_source !== 'computed_from_pattern' || child.starts_week !== null) continue
      if (child.open_date) child.starts_week = weekOf(child.open_date, week1)
      else if (child.skip_weeks.length) {
        const skipped = new Set(child.skip_weeks.map(d => weekOf(d, week1)))
        child.starts_week = 1
        while (skipped.has(child.starts_week)) child.starts_week++
      }
    }
}

// "Weekly" with no known start would put made-up dates on the calendar: keep the wording as a hint instead.
function dropUnanchoredPatterns(course: Course) {
  for (const child of allChildren(course)) {
    if (child.date_source !== 'computed_from_pattern' || child.starts_week !== null || child.open_date || child.close_date) continue
    const at = (verb: string, day: string | null, time: string | null) => day && `${verb} ${day}${time ? ` ${time}` : ''}`
    child.date_hint ??= [child.frequency, at('opens', child.open_day_of_week, child.open_time), at('due', child.close_day_of_week, child.close_time), 'start not stated'].filter(Boolean).join(', ')
    Object.assign(child, { date_source: 'unknown', open_day_of_week: null, close_day_of_week: null, frequency: null } satisfies Partial<Child>)
  }
}

// UofC usernames stop at 20 characters, and Claude likes to "complete" them. Trust the PDF's own text.
function fixEmails(course: Course, pdfText: string) {
  const flat = pdfText.replace(/\s/g, '').toLowerCase()
  for (const person of [...course.instructors, ...course.teaching_assistants]) {
    let [user, domain = ''] = (person.email ?? '').toLowerCase().split('@')
    // cut off where the PDF wraps the line ("name@ucalgary.")
    if (user && domain !== 'ucalgary.ca' && 'ucalgary.ca'.startsWith(domain) && flat.includes(`${user}@ucalgary.ca`)) {
      domain = 'ucalgary.ca'
      person.email = `${user}@${domain}`
    }
    const short = `${user.slice(0, 20)}@${domain}`
    if (domain && user.length > 20 && !flat.includes(`${user}@${domain}`) && flat.includes(short)) person.email = short
  }
}

// "Opens 6 PM" + "available within a 24 hour window": Claude skips the closing time, so find the length in the PDF text.
// Only for online tests with no closing time, and only if the outline mentions a single window length.
function fillWindows(course: Course, pdfText: string) {
  const lengths = new Set([...pdfText.matchAll(/\b(\d{1,3})[\s-]*(?:hours?|hrs?)[\s-]+window\b/gi)].map(m => Number(m[1])))
  if (lengths.size !== 1) return
  const [hours] = lengths
  for (const c of course.grading_components) for (const child of c.children) {
    if (child.modality !== 'online' || !/quiz|test|exam|midterm/i.test(`${c.name} ${child.name}`)) continue
    if (!child.open_date || !child.open_time || child.close_time) continue
    const close = new Date(Date.parse(`${child.open_date}T${child.open_time}:00Z`) + hours * 36e5).toISOString()
    if (child.close_date && child.close_date !== close.slice(0, 10)) continue // the outline may print its own closing date
    child.close_date = close.slice(0, 10)
    child.close_time = close.slice(11, 16)
  }
}

/** week1 = the Monday of the first week of classes */
export function complete(reported: Course, pdfText: string, week1: string | null): Course {
  const course = structuredClone(reported)
  dropUngraded(course)
  addF(course)
  fillComponentWeights(course)
  fillCounts(course)
  fillSkippedWeeks(course)
  fillClassTimes(course)
  fillEndTimes(course)
  fillRelativeDueDates(course)
  fillFromTimetable(course)
  fillWeightsAndWeeks(course, week1)
  dropUnanchoredPatterns(course)
  fixEmails(course, pdfText)
  fillWindows(course, pdfText)
  return course
}
