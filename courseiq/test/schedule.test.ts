import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Child, Component, Course, SelectedSections, Semester } from '../src/types.ts'
import { newChild, newComponent, withItems } from '../src/utils/course.ts'
import { holidaysOf } from '../src/utils/holidays.ts'
import { sampleCourse } from '../src/utils/sampleCourse.ts'
import { readDates, removeEvent, scheduleOf, withDates } from '../src/utils/schedule.ts'
import { currentSemester, suggestedDates, weeksOf } from '../src/utils/semesters.ts'

const FALL: Semester = { id: 'x', season: 'Fall', year: 2026, ...suggestedDates('Fall', 2026).dates } // Sep 1 - Dec 4, break Nov 8-14
const WINTER: Semester = { id: 'y', season: 'Winter', year: 2026, ...suggestedDates('Winter', 2026).dates } // Jan 12 - Apr 10

const component = (name: string, children: Partial<Child>[], more: Partial<Component> = {}): Component =>
  ({ ...newComponent(), name, weight_percent: 100, total_count: children.length, children: children.map(c => ({ ...newChild(name), ...c })), ...more })
const section = (section_id: string, day: 'Monday' | 'Thursday' | 'Friday', meeting_time: string) =>
  ({ section_id, type: null, meeting_days: [day], meeting_time, location: null, carries_attendance: false })
const course = (components: Component[], labs: ReturnType<typeof section>[] = [], selectedSections: SelectedSections = {}) => {
  const data: Course = { ...sampleCourse(FALL).data, sections: { lectures: [], labs, tutorials: [], seminars: [] }, grading_components: components }
  return { data, selectedSections }
}
const show = (c: ReturnType<typeof course>, semester = FALL) =>
  scheduleOf(c, semester).events.map(e => `${e.date} ${e.title}${e.label && ` (${e.label})`}${e.time ? ` ${e.time}${e.endTime ? `-${e.endTime}` : ''}` : ''}`)
const weekly: Partial<Child> = { date_source: 'computed_from_pattern', frequency: 'weekly', starts_week: 2 }

test('weekly labs skip holidays, the term break and midterm days, and keep their count', () => {
  const c = course([
    component('Labs', [{ ...weekly, open_day_of_week: 'Wednesday' }], { total_count: 10 }),
    component('Midterm', [{ date_source: 'explicit', open_date: '2026-10-21', close_date: '2026-10-21' }]),
  ])
  const labs = show(c).filter(e => e.includes('Lab'))
  assert.equal(labs.length, 10)
  for (const closed of ['2026-09-30', '2026-11-11', '2026-10-21']) assert.ok(!labs.some(l => l.startsWith(closed)), closed)
  assert.equal(labs[0], '2026-09-09 Lab 1 (Session)')
  assert.equal(labs.at(-1), '2026-12-02 Lab 10 (Session)')
})

test('a weekly deadline on a holiday stays there, with a warning', () => {
  const { events } = scheduleOf(course([component('Assignments', [{ ...weekly, starts_week: 6, close_day_of_week: 'Monday' }], { total_count: 2 })]), FALL)
  assert.deepEqual(events.map(e => e.date), ['2026-10-05', '2026-10-12'])
  assert.match(events[1].notes[0], /Thanksgiving/)
})

test('an in-class quiz cannot happen in the term break', () => {
  const c = course([component('Quizzes', [{ ...weekly, starts_week: 10, in_class: true, modality: 'online', open_day_of_week: 'Friday', close_day_of_week: 'Friday' }], { total_count: 2 })])
  assert.deepEqual(show(c), ['2026-11-06 Quiz 1 (In class)', '2026-11-20 Quiz 2 (In class)'])
})

test('repeating items stop at the last day of classes, skip the weeks the outline names, and follow a real first date', () => {
  const c = course([component('Quizzes', [{ ...weekly, starts_week: null, open_date: '2026-11-19', close_day_of_week: 'Friday', skip_weeks: ['2026-11-23'] }], { total_count: 9 })])
  assert.deepEqual(show(c), ['2026-11-20 Quiz 1 (Due)', '2026-12-04 Quiz 2 (Due)'])
})

test('a lab takes its day and time from the chosen section', () => {
  const labs = [section('B01', 'Monday', '09:00-10:50'), section('B02', 'Thursday', '14:00-15:50')]
  const parts = [component('Labs', [{ ...weekly, requires_section_selection: true }], { total_count: 1 })]
  assert.deepEqual(show(course(parts, labs)), [])
  assert.equal(scheduleOf(course(parts, labs), FALL).undated[0].reason, 'section')
  assert.deepEqual(show(course(parts, labs, { labs: 'B02' })), ['2026-09-10 Labs (Session) 14:00-15:50'])
  assert.deepEqual(show(course(parts, labs.slice(0, 1))), ['2026-09-14 Labs (Session) 09:00-10:50']) // only one: nothing to choose; Sep 7 is Labour Day
})

test('week numbers and "week of" become dates', () => {
  const labs = [section('B01', 'Thursday', '09:00-10:50')]
  assert.deepEqual(show(course([component('Essay', [{ date_source: 'week_number', close_week: 4, close_day_of_week: 'Friday', close_time: '17:00' }])])), ['2026-09-25 Essay (Due) 17:00'])
  const quiz = { date_hint: 'Week of January 26, in registered lab', requires_section_selection: true }
  assert.deepEqual(show(course([component('Quiz', [quiz])], labs), WINTER), ['2026-01-29 Quiz 09:00-10:50'])
  // Two dates in one hint: which one? Better to ask the student
  const two = { ...quiz, date_hint: 'Weeks of January 26 and February 9' }
  assert.deepEqual(scheduleOf(course([component('Quiz', [two])], labs), WINTER).undated.map(u => [u.reason, u.hint]), [['dates', two.date_hint]])
})

test('an exam is one event with an end time; an online window is two', () => {
  const day = { date_source: 'explicit' as const, open_date: '2026-10-20', close_date: '2026-10-20' }
  assert.deepEqual(show(course([component('Midterm', [{ ...day, open_time: '18:00', close_time: '20:00' }])])), ['2026-10-20 Midterm 18:00-20:00'])
  assert.deepEqual(show(course([component('Quiz', [{ ...day, modality: 'online', open_time: '08:00', close_time: '23:59' }])])), ['2026-10-20 Quiz (Opens) 08:00', '2026-10-20 Quiz (Due) 23:59'])
})

test('an unknown date is listed with its hint, and a component without items still shows up', () => {
  const data = withItems(course([component('Final Exam', [])]).data)
  assert.deepEqual(scheduleOf({ data, selectedSections: {} }, FALL).undated.map(u => [u.name, u.reason, u.kind]), [['Final Exam', 'dates', 'exam']])
})

test('an explicit lab on the wrong weekday gets a warning', () => {
  const c = course([component('Lab 1', [{ date_source: 'explicit', open_date: '2026-09-22' }])], [section('B01', 'Monday', '09:00-10:50')])
  assert.match(scheduleOf(c, FALL).events[0].notes[0], /Sep 22 is a Tuesday, but your section meets on Monday/)
})

test('removing a lab renumbers the rest and repairs "due the day before the next lab"', () => {
  const lab = (n: number, open_date: string, close_date: string | null) => ({ name: `Lab ${n}`, date_source: 'explicit' as const, open_date, close_date, due_days_before_next: 1 })
  const c = course([component('Labs', [lab(1, '2026-09-14', '2026-09-20'), lab(2, '2026-09-21', '2026-09-27'), lab(3, '2026-09-28', null)])])
  const schedule = scheduleOf(c, FALL)
  assert.deepEqual(schedule.undated.map(u => u.reason), ['due'])
  const { children } = removeEvent(c.data, schedule.events.find(e => e.title === 'Lab 2')!).grading_components[0]
  assert.deepEqual(children.map(k => [k.name, k.open_date, k.close_date]), [['Lab 1', '2026-09-14', '2026-09-27'], ['Lab 2', '2026-09-28', null]])
})

test('removing one week of a repeating item skips that week', () => {
  const c = course([component('Quizzes', [{ ...weekly, close_day_of_week: 'Friday' }], { total_count: 3 })])
  const data = removeEvent(c.data, scheduleOf(c, FALL).events[1])
  assert.deepEqual(show({ ...c, data }).map(e => e.slice(0, 10)), ['2026-09-11', '2026-09-25', '2026-10-02'])
})

test('the student can type the first date and repeat it', () => {
  const form = { repeat: 'weekly' as const, open: '2026-09-10', openTime: '08:00', close: '2026-09-20', closeTime: '23:59' }
  const c = course([component('Assignments', [{}], { total_count: 2 })])
  c.data.grading_components[0].children[0] = withDates(c.data.grading_components[0].children[0], form)
  assert.deepEqual(show(c).map(e => e.slice(0, 10)), ['2026-09-10', '2026-09-17', '2026-09-20', '2026-09-27']) // 10 days each time
  assert.deepEqual(readDates(c, { component: 0, child: 0 }, FALL), form)
  const halfTyped = withDates(newChild('Quiz'), { ...form, open: null, close: '0002-09-10' })
  const started = performance.now()
  show(course([component('Quizzes', [halfTyped], { total_count: 2 })]))
  assert.ok(performance.now() - started < 50)
})

test('semesters: weeks, holidays and the current one', () => {
  const weeks = weeksOf(FALL)
  assert.equal(weeks[0].monday, '2026-08-31')
  assert.deepEqual(weeks.filter(w => w.isBreak).map(w => w.monday), ['2026-11-09'])
  assert.equal(weeks.at(-1)!.sunday, '2026-12-20')
  const holidays = holidaysOf(2026)
  for (const day of ['2026-02-16', '2026-04-03', '2026-04-06', '2026-05-18', '2026-09-07', '2026-10-12']) assert.ok(holidays.has(day), day)
  const past = { ...FALL, id: 'past', lastDayOfClasses: '2020-12-01', endOfExams: null }
  const soon = { ...FALL, id: 'soon', lastDayOfClasses: '2099-04-01', endOfExams: null }
  const later = { ...FALL, id: 'later', lastDayOfClasses: '2099-12-01', endOfExams: null }
  assert.equal(currentSemester([later, soon, past])?.id, 'soon')
  assert.equal(currentSemester([past])?.id, 'past')
  assert.equal(currentSemester([]), undefined)
})
