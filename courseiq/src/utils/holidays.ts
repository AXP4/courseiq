import { addDays, dayInWeek, mondayOf, weekdayOf, type Weekday } from './dates.ts'

const date = (year: number, month: number, day: number) => `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`

/** e.g. the 3rd Monday of February */
export function nthWeekday(year: number, month: number, day: Weekday, n: number) {
  let d = date(year, month, 1)
  while (weekdayOf(d) !== day) d = addDays(d, 1)
  return addDays(d, (n - 1) * 7)
}

// Meeus/Jones/Butcher algorithm: Easter Sunday for any year
function easter(year: number) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4), k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const n = h + l - 7 * m + 114
  return date(year, Math.floor(n / 31), (n % 31) + 1)
}

/** Days without classes at UofC: date → name */
export function holidaysOf(year: number): Map<string, string> {
  return new Map([
    [date(year, 1, 1), "New Year's Day"],
    [nthWeekday(year, 2, 'Monday', 3), 'Family Day'],
    [addDays(easter(year), -2), 'Good Friday'],
    [addDays(easter(year), 1), 'Easter Monday'],
    [mondayOf(date(year, 5, 24)), 'Victoria Day'], // the last Monday before May 25
    [date(year, 7, 1), 'Canada Day'],
    [nthWeekday(year, 8, 'Monday', 1), 'Heritage Day'],
    [nthWeekday(year, 9, 'Monday', 1), 'Labour Day'],
    [date(year, 9, 30), 'Truth and Reconciliation Day'],
    [nthWeekday(year, 10, 'Monday', 2), 'Thanksgiving'],
    [date(year, 11, 11), 'Remembrance Day'],
    [date(year, 12, 25), 'Christmas Day'],
  ])
}

/** The usual reading week: around Family Day in Winter and Remembrance Day in Fall */
export function usualBreak(season: string, year: number) {
  const monday = season === 'Winter' ? nthWeekday(year, 2, 'Monday', 3) : season === 'Fall' ? mondayOf(date(year, 11, 11)) : null
  return { termBreakStart: monday && addDays(monday, -1), termBreakEnd: monday && dayInWeek(monday, 'Saturday') }
}
