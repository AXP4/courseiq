// Dates are "YYYY-MM-DD" text and all maths is in UTC, so daylight saving can never shift a day.
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const
export type Weekday = typeof DAYS[number]
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const utc = (date: string) => new Date(`${date}T00:00:00Z`)
const key = (d: Date) => d.toISOString().slice(0, 10)

export function addDays(date: string, days: number) {
  const d = utc(date)
  d.setUTCDate(d.getUTCDate() + days)
  return key(d)
}
export const daysBetween = (from: string, to: string) => (utc(to).getTime() - utc(from).getTime()) / 864e5
export const weekdayOf = (date: string): Weekday => DAYS[utc(date).getUTCDay()]
export const mondayOf = (date: string) => addDays(date, -((utc(date).getUTCDay() + 6) % 7))
/** The given weekday in the week that starts on this Monday */
export const dayInWeek = (monday: string, day: Weekday) => addDays(monday, (DAYS.indexOf(day) + 6) % 7)
export const weekNumber = (date: string, firstDayOfClasses: string) => Math.floor(daysBetween(mondayOf(firstDayOfClasses), date) / 7) + 1

export function today() {
  const d = new Date()
  return key(new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())))
}

export const monthName = (date: string) => MONTHS[Number(date.slice(5, 7)) - 1]
export const shortDate = (date: string) => `${monthName(date)} ${Number(date.slice(8))}`
export const longDate = (date: string) => `${weekdayOf(date).slice(0, 3)}, ${shortDate(date)}, ${date.slice(0, 4)}`

export function formatTime(time: string) {
  const [h, m] = time.split(':').map(Number)
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`
}
export const minutesBetween = (from: string, to: string) => {
  const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
  return minutes(to) - minutes(from)
}
