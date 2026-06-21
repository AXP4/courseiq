// Local copy of toDateKey — avoids circular import with calendarUtils
function _dk(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

// Nth weekday of a month (weekday: 0=Sun … 6=Sat, n: 1-based)
function _nthWeekday(year, month, weekday, n) {
  const d = new Date(year, month, 1)
  const diff = (weekday - d.getDay() + 7) % 7
  d.setDate(1 + diff + (n - 1) * 7)
  return d
}

// Meeus/Jones/Butcher algorithm — calculates Easter Sunday for any year
function _easter(year) {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31) - 1 // 0-indexed
  const day   = ((h + l - 7 * m + 114) % 31) + 1
  return new Date(year, month, day)
}

/**
 * Returns an ordered list of { name, date } for every Alberta statutory holiday
 * in the given year.  This is the single source of truth — all other helpers
 * derive from it.
 */
export function getHolidayList(year) {
  const list = []
  const add  = (d, name) => list.push({ name, date: _dk(d) })

  // ── Fixed holidays ──────────────────────────────────────────────────────────
  add(new Date(year,  0,  1), "New Year's Day")
  add(new Date(year,  6,  1), 'Canada Day')
  add(new Date(year, 10, 11), 'Remembrance Day')
  add(new Date(year, 11, 25), 'Christmas Day')

  // ── Floating holidays ───────────────────────────────────────────────────────

  // Family Day (Alberta): 3rd Monday of February
  add(_nthWeekday(year, 1, 1, 3), 'Family Day')

  // Victoria Day: Monday strictly before May 25
  const may25    = new Date(year, 4, 25)
  const may25day = may25.getDay()
  const daysBack = may25day === 1 ? 7 : (may25day === 0 ? 6 : may25day - 1)
  add(new Date(year, 4, 25 - daysBack), 'Victoria Day')

  // Thanksgiving: 2nd Monday of October
  add(_nthWeekday(year, 9, 1, 2), 'Thanksgiving')

  // Good Friday: Easter Sunday − 2 days
  // Easter Monday: Easter Sunday + 1 day (UofC is closed)
  const easter       = _easter(year)
  const goodFriday   = new Date(easter)
  goodFriday.setDate(easter.getDate() - 2)
  add(goodFriday, 'Good Friday')
  const easterMonday = new Date(easter)
  easterMonday.setDate(easter.getDate() + 1)
  add(easterMonday, 'Easter Monday')

  return list
}

/** Set of YYYY-MM-DD strings for all holidays in the year. */
export function getHolidaysForYear(year) {
  return new Set(getHolidayList(year).map(h => h.date))
}

/** True when dateKey (YYYY-MM-DD) falls within the closed interval [start, end]. */
export function isInTermBreak(dateKey, termBreakStart, termBreakEnd) {
  if (!termBreakStart || !termBreakEnd || !dateKey) return false
  return dateKey >= termBreakStart && dateKey <= termBreakEnd
}

/**
 * Computes default term-break dates for Fall / Winter semesters.
 * Fall  → Mon–Fri of the week that contains Remembrance Day (Nov 11)
 * Winter → Mon–Fri of Family Day week (3rd Monday of February)
 */
export function getDefaultTermBreak(season, year) {
  if (season === 'Winter') {
    const familyDay = _nthWeekday(year, 1, 1, 3)   // 3rd Monday of Feb
    return {
      termBreakStart: _dk(familyDay),
      termBreakEnd:   _dk(new Date(year, 1, familyDay.getDate() + 4)),
    }
  }
  if (season === 'Fall') {
    const nov11    = new Date(year, 10, 11)
    const nov11day = nov11.getDay()
    const toMon    = nov11day === 0 ? 6 : nov11day - 1   // days back to Monday
    const breakMon = new Date(year, 10, 11 - toMon)
    return {
      termBreakStart: _dk(breakMon),
      termBreakEnd:   _dk(new Date(year, 10, breakMon.getDate() + 4)),
    }
  }
  return { termBreakStart: null, termBreakEnd: null }
}
