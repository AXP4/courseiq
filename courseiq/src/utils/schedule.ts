// Turns what the outline says into calendar events. Nothing here is stored: it is worked out
// again on every view, so corrected semester dates or a new section choice apply right away.
import type { Child, Color, Component, Course, SavedCourse, Semester } from '../types.ts'
import { classOf, itemCount, kindOf, numbered, typesToChoose, type Kind } from './course.ts'
import { addDays, dayInWeek, daysBetween, minutesBetween, mondayOf, shortDate, weekdayOf, type Weekday } from './dates.ts'
import { holidaysOf } from './holidays.ts'
import { inBreak } from './semesters.ts'

type ScheduledCourse = Pick<SavedCourse, 'data' | 'selectedSections'>
/** Where an item lives inside the course */
export type Ref = { component: number; child: number }

type Dated = { name: string; open: string | null; openTime: string | null; close: string | null; closeTime: string | null; monday?: string }
type Missing = 'section' | 'dates' | 'due'

export type CalendarEvent = {
  ref: Ref
  title: string
  kind: Kind
  date: string
  time: string | null
  endTime: string | null
  label: string // "In class", "Session", "Opens", "Due"…
  opensOnly: boolean
  estimated: boolean // we worked the date out from a pattern or a week number
  choice: boolean // "do one of these"
  notes: string[]
  monday?: string // set for one week of a repeating item
}
export type Undated = { ref: Ref; name: string; kind: Kind; reason: Missing; hint: string | null }
export type CourseLabel = { id: string; code: string; color: Color }

type Context = { course: ScheduledCourse; semester: Semester; holidays: Map<string, string>; midterms: Set<string> }

function contextOf(course: ScheduledCourse, semester: Semester): Context {
  const midterms = new Set<string>()
  for (const c of course.data.grading_components) for (const child of c.children)
    if (/midterm/i.test(`${c.name} ${child.name}`) && kindOf(child, c) === 'exam' && child.date_source === 'explicit')
      for (const d of [child.open_date, child.close_date]) if (d) midterms.add(d)
  return { course, semester, holidays: holidaysOf(semester.year), midterms }
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
/** "Week of January 26, in registered lab" → that week's Monday */
function weekInHint(hint: string | null, { year, ...semester }: Semester): string | null {
  if (!hint || !/\bweeks? of\b/i.test(hint)) return null
  const found = [...hint.matchAll(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (\d{1,2})\b/gi)]
  if (found.length !== 1) return null
  const day = Number(found[0][2])
  const date = `${year}-${String(MONTHS.indexOf(found[0][1].toLowerCase()) + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  if (day < 1 || day > 28 && Number.isNaN(Date.parse(date))) return null
  return date >= mondayOf(semester.firstDayOfClasses) && date <= semester.lastDayOfClasses ? mondayOf(date) : null
}

/** Every date we can work out for one item, or what is missing */
function datesOf(child: Child, component: Component, ctx: Context): { dates: Dated[]; missing?: Missing } {
  const { course, semester } = ctx
  const kind = kindOf(child, component)
  const base: Dated = { name: child.name, open: child.open_date, openTime: child.open_time, close: child.close_date, closeTime: child.close_time }

  if (child.date_source === 'explicit') {
    if (!base.open && !base.close) return { dates: [], missing: 'dates' }
    return { dates: [base], missing: child.due_days_before_next && !base.close ? 'due' : undefined }
  }

  // "In your lab": the day and time come from the student's own section
  const inOwnClass = child.requires_section_selection || !!child.during || kind === 'lab'
  const section = inOwnClass ? classOf(course, child, kind) : undefined
  const classDay = section?.meeting_days[0] ?? null
  const noDay = () => ({ dates: [], missing: inOwnClass && !section && typesToChoose(course.data).some(t => !course.selectedSections[t]) ? 'section' as const : 'dates' as const })
  const [start, end] = section?.meeting_time?.split('-').map(t => t.trim()) ?? []
  const withClassTimes = (d: Dated, ownDeadline: boolean): Dated => ({
    ...d, openTime: d.openTime ?? (d.open && start ? start : null), closeTime: d.closeTime ?? (d.open && !ownDeadline && end ? end : null),
  })

  if (child.date_source === 'computed_from_pattern') {
    const first = child.open_date ?? child.close_date
    const week1 = mondayOf(semester.firstDayOfClasses)
    let monday = first ? mondayOf(first) : child.starts_week ? addDays(week1, (child.starts_week - 1) * 7) : null
    let openDay: Weekday | null = child.open_day_of_week
    if (!openDay && (child.requires_section_selection || !child.close_day_of_week)) {
      openDay = classDay ?? (child.open_date && !child.requires_section_selection ? weekdayOf(child.open_date) : null)
      if (!openDay) return noDay()
    }
    if (!monday) return { dates: [], missing: 'dates' }

    const count = itemCount(component)
    const step = child.frequency === 'biweekly' ? 14 : 7
    // A first date before the semester (or a half-typed year): jump ahead instead of walking there week by week
    const early = daysBetween(monday, week1)
    if (early > 0) monday = addDays(monday, Math.ceil(early / step) * step)
    const firstGap = child.open_date && child.close_date ? daysBetween(child.open_date, child.close_date) : null
    const dates: Dated[] = []
    for (; monday <= semester.lastDayOfClasses && (count === null || dates.length < count); monday = addDays(monday, step)) {
      if (child.skip_weeks.includes(monday)) continue
      const open = openDay && dayInWeek(monday, openDay)
      let close = child.close_day_of_week && dayInWeek(monday, child.close_day_of_week)
      if (open && firstGap !== null) close = addDays(open, firstGap)
      else if (open && close && close < open) close = addDays(close, 7)
      const day = (open ?? close)!
      if (day < semester.firstDayOfClasses) continue
      if (day > semester.lastDayOfClasses) break
      // No class that day, so a lab or in-class quiz moves to the next free week. Other deadlines stay where the outline puts them.
      const inClass = kind === 'lab' || child.in_class || !!child.during
      if (inClass && (ctx.holidays.has(day) || inBreak(day, semester)) || (kind === 'lab' && ctx.midterms.has(day))) continue
      const name = count === 1 ? child.name : numbered(child.name, dates.length + 1)
      dates.push(withClassTimes({ ...base, name, open, close: close ?? open, monday }, !!child.close_day_of_week))
    }
    return dates.length ? { dates } : { dates, missing: 'dates' }
  }

  // "Week 4", or "week of January 26"
  const inWeek = (n: number | null) => n === null ? null : addDays(mondayOf(semester.firstDayOfClasses), (n - 1) * 7)
  const hinted = child.date_source === 'unknown' && inOwnClass ? weekInHint(child.date_hint, semester) : null
  const openWeek = hinted ?? inWeek(child.open_week)
  const closeWeek = hinted ?? inWeek(child.close_week)
  if (!openWeek && !closeWeek) return { dates: [], missing: 'dates' }
  const openDay = child.open_day_of_week ?? classDay
  const closeDay = child.close_day_of_week ?? openDay
  if (!closeDay) return noDay()
  const open = openWeek && openDay ? dayInWeek(openWeek, openDay) : null
  const close = closeWeek ? dayInWeek(closeWeek, closeDay) : open
  return { dates: [withClassTimes({ ...base, open, close }, !!child.close_day_of_week)] }
}

function eventsOf(d: Dated, child: Child, component: Component, ref: Ref, ctx: Context): CalendarEvent[] {
  const kind = kindOf(child, component)
  const inPerson = child.modality !== 'online' || child.in_class || !!child.during // an online quiz can still be written in class
  const explicit = child.date_source === 'explicit'

  function event(date: string, time: string | null, label: string, more: Partial<CalendarEvent> = {}): CalendarEvent {
    const notes = [...more.notes ?? []]
    const closed = ctx.holidays.get(date) ?? (inBreak(date, ctx.semester) ? 'the term break' : null)
    if (closed) notes.push(`This falls on ${closed}. That may be on purpose, but check D2L.`)
    return { ref, title: d.name, kind, date, time, endTime: null, label, opensOnly: false, estimated: !explicit, choice: child.requires_student_choice, monday: d.monday, ...more, notes }
  }

  const section = kind === 'lab' && explicit && inPerson && d.open ? classOf(ctx.course, child, kind) : undefined
  const wrongDay = section && !section.meeting_days.some(day => day === weekdayOf(d.open!))
    ? [`${shortDate(d.open!)} is a ${weekdayOf(d.open!)}, but your section meets on ${section.meeting_days.join(' and ')}. Check D2L.`] : []

  const oneDay = d.open && (!d.close || d.close === d.open)
  const length = d.openTime && d.closeTime ? minutesBetween(d.openTime, d.closeTime) : 0

  // Something you sit through (an exam, a lab): one event with a start and an end
  if (oneDay && inPerson && length >= 0 && length <= 240 && (child.in_class || child.during || kind === 'exam' || kind === 'quiz' || kind === 'lab'))
    return [event(d.open!, d.openTime ?? d.closeTime, child.in_class ? 'In class' : kind === 'lab' ? 'Session' : '', { endTime: length ? d.closeTime : null, notes: wrongDay })]

  if (oneDay && d.close && !(d.openTime && d.closeTime)) return [event(d.close, d.closeTime ?? d.openTime, d.openTime ? 'Opens & due' : 'Due', { notes: wrongDay })]

  const events: CalendarEvent[] = []
  if (d.open) events.push(event(d.open, d.openTime, kind === 'lab' && inPerson ? 'Session' : 'Opens', { opensOnly: true, notes: wrongDay }))
  if (d.close) events.push(event(d.close, d.closeTime, 'Due', { notes: child.due_days_before_next && explicit ? ['Worked out from when the next one opens. Check D2L.'] : [] }))
  return events
}

export function scheduleOf(course: ScheduledCourse, semester: Semester): { events: CalendarEvent[]; undated: Undated[] } {
  const ctx = contextOf(course, semester)
  const events: CalendarEvent[] = []
  const undated: Undated[] = []
  course.data.grading_components.forEach((c, component) => c.children.forEach((child, i) => {
    const ref = { component, child: i }
    const { dates, missing } = datesOf(child, c, ctx)
    for (const d of dates) events.push(...eventsOf(d, child, c, ref, ctx))
    if (missing) {
      const week = child.date_source === 'week_number' ? child.close_week ?? child.open_week : null
      undated.push({ ref, name: child.name || c.name, kind: kindOf(child, c), reason: missing, hint: child.date_hint ?? (week ? `Week ${week}` : null) })
    }
  }))
  events.sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '99').localeCompare(b.time ?? '99'))
  return { events, undated }
}

// ── Changes the student makes ───────────────────────────────────────────────

export type DateForm = { repeat: 'once' | 'weekly' | 'biweekly'; open: string | null; openTime: string | null; close: string | null; closeTime: string | null }

/** What the date editor shows: the item's dates, or the first ones if it repeats */
export function readDates(course: ScheduledCourse, ref: Ref, semester: Semester): DateForm {
  const component = course.data.grading_components[ref.component]
  const child = component.children[ref.child]
  const first = datesOf(child, component, contextOf(course, semester)).dates[0]
  const repeat = child.date_source === 'computed_from_pattern' ? child.frequency ?? 'weekly' : 'once'
  return first ? { repeat, open: first.open, openTime: first.openTime, close: first.close, closeTime: first.closeTime }
    : { repeat, open: null, openTime: child.open_time, close: null, closeTime: child.close_time }
}

export function withDates(child: Child, { repeat, open, openTime, close, closeTime }: DateForm): Child {
  const pattern = repeat !== 'once'
  return {
    ...child,
    date_source: !open && !close ? 'unknown' : pattern ? 'computed_from_pattern' : 'explicit',
    open_date: open, open_time: openTime, close_date: close, close_time: closeTime,
    open_day_of_week: pattern && open ? weekdayOf(open) : null,
    close_day_of_week: pattern && close ? weekdayOf(close) : null,
    frequency: pattern ? repeat : null,
    skip_weeks: pattern ? child.skip_weeks : [],
    open_week: null, close_week: null, starts_week: null,
    due_days_before_next: close ? null : child.due_days_before_next,
    requires_section_selection: false,
  }
}

export const changeChild = (data: Course, ref: Ref, change: (child: Child) => Child): Course => ({
  ...data,
  grading_components: data.grading_components.map((c, i) => i !== ref.component ? c
    : { ...c, children: c.children.map((child, k) => k === ref.child ? change(child) : child) }),
})

/** Removes one item. For one week of a repeating item, that week is skipped instead. */
export function removeEvent(data: Course, { ref, monday }: Pick<CalendarEvent, 'ref' | 'monday'>): Course {
  if (monday) return changeChild(data, ref, child => ({ ...child, skip_weeks: [...child.skip_weeks, monday].sort() }))
  return {
    ...data,
    grading_components: data.grading_components.map((c, i) => {
      if (i !== ref.component) return c
      const prefix = /^(.*?)\d+$/.exec(c.children[ref.child].name)?.[1]
      const left = c.children.filter((_, k) => k !== ref.child)
      let n = 0
      const children = left.map((child, k) => {
        // "Lab 4" becomes "Lab 3", and "due the day before the next lab" follows the new next lab
        const name = prefix !== undefined && child.name.startsWith(prefix) && /^\d+$/.test(child.name.slice(prefix.length)) ? `${prefix}${++n}` : child.name
        if (!child.due_days_before_next) return { ...child, name }
        const next = left[k + 1]?.open_date
        return { ...child, name, close_date: next ? addDays(next, -child.due_days_before_next) : null }
      })
      return { ...c, children }
    }),
  }
}
