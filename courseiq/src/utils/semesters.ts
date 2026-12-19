import type { Season, Semester, SemesterDates } from '../types.ts'
import { addDays, dayInWeek, mondayOf, today } from './dates.ts'
import { usualBreak } from './holidays.ts'

export const SEASONS: Season[] = ['Winter', 'Spring', 'Summer', 'Fall']
export const labelOf = (s: { season: string; year: number }) => `${s.season} ${s.year}`

// Copied from ucalgary.ca/registrar/dates on 2026-12-19
const PUBLISHED: Record<string, SemesterDates> = {
  'Spring 2026': { firstDayOfClasses: '2026-05-04', lastDayOfClasses: '2026-06-15', startOfExams: '2026-06-17', endOfExams: '2026-06-20', termBreakStart: null, termBreakEnd: null },
  'Summer 2026': { firstDayOfClasses: '2026-06-29', lastDayOfClasses: '2026-08-12', startOfExams: '2026-08-14', endOfExams: '2026-08-18', termBreakStart: null, termBreakEnd: null },
  'Fall 2026': { firstDayOfClasses: '2026-09-01', lastDayOfClasses: '2026-12-04', startOfExams: '2026-12-08', endOfExams: '2026-12-18', termBreakStart: '2026-11-08', termBreakEnd: '2026-11-14' },
  'Winter 2027': { firstDayOfClasses: '2027-01-11', lastDayOfClasses: '2027-04-13', startOfExams: '2027-04-16', endOfExams: '2027-04-27', termBreakStart: '2027-02-14', termBreakEnd: '2027-02-20' },
}

/** A starting point for the admin, who checks the dates before saving */
export function suggestedDates(season: Season, year: number): { dates: SemesterDates; published: boolean } {
  const published = PUBLISHED[labelOf({ season, year })]
  if (published) return { dates: published, published: true }
  const firstMondayFrom = (day: string) => mondayOf(addDays(`${year}-${day}`, 6))
  const usual = {
    Winter: { firstDayOfClasses: firstMondayFrom('01-09'), lastDayOfClasses: `${year}-04-10`, startOfExams: `${year}-04-14`, endOfExams: `${year}-04-25` },
    Spring: { firstDayOfClasses: firstMondayFrom('05-04'), lastDayOfClasses: `${year}-06-15`, startOfExams: `${year}-06-17`, endOfExams: `${year}-06-20` },
    Summer: { firstDayOfClasses: firstMondayFrom('06-29'), lastDayOfClasses: `${year}-08-12`, startOfExams: `${year}-08-14`, endOfExams: `${year}-08-18` },
    Fall: { firstDayOfClasses: `${year}-09-01`, lastDayOfClasses: `${year}-12-04`, startOfExams: `${year}-12-08`, endOfExams: `${year}-12-18` },
  }[season]
  return { dates: { ...usual, ...usualBreak(season, year) }, published: false }
}

const endOf = (s: Semester) => s.endOfExams ?? s.lastDayOfClasses

/** The semester that is running now, else the next one, else the latest one */
export function currentSemester(semesters: Semester[]): Semester | undefined {
  const upcoming = semesters.filter(s => endOf(s) >= today()).sort((a, b) => endOf(a).localeCompare(endOf(b)))
  return upcoming[0] ?? semesters[0]
}

export type Week = { num: number; monday: string; sunday: string; isBreak: boolean }
export function weeksOf(s: Semester): Week[] {
  const weeks: Week[] = []
  for (let monday = mondayOf(s.firstDayOfClasses); monday <= endOf(s); monday = addDays(monday, 7))
    weeks.push({ num: weeks.length + 1, monday, sunday: dayInWeek(monday, 'Sunday'), isBreak: inBreak(monday, s) })
  return weeks
}

export const inBreak = (date: string, s: SemesterDates) =>
  !!s.termBreakStart && !!s.termBreakEnd && date >= s.termBreakStart && date <= s.termBreakEnd
