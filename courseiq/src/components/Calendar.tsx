import { useMemo, useState } from 'react'
import type { Color, CourseChanges, SavedCourse, Semester } from '../types.ts'
import { KIND_NAMES } from '../utils/course.ts'
import { addDays, formatTime, monthName, shortDate, today, weekdayOf } from '../utils/dates.ts'
import { holidaysOf } from '../utils/holidays.ts'
import { scheduleOf, type CalendarEvent } from '../utils/schedule.ts'
import { weeksOf, type Week } from '../utils/semesters.ts'
import UndatedItems from './UndatedItems.tsx'

type CourseEvent = CalendarEvent & { code: string; color: Color }
type Day = { holiday?: string; events: CourseEvent[] }

export const timeRange = (e: CalendarEvent) => e.time && formatTime(e.time) + (e.endTime ? ` – ${formatTime(e.endTime)}` : '')

// "Opens" is a dashed outline, anything due or happening is solid; dates we worked out are paler
const eventStyle = ({ bg, text }: Color, e: CalendarEvent) => {
  const line = e.opensOnly ? `1px dashed ${bg}` : '0 solid transparent'
  return {
    backgroundColor: bg + (e.opensOnly ? '0D' : '22'), color: text, opacity: e.estimated ? 0.75 : 1,
    borderTop: line, borderRight: line, borderBottom: line, borderLeft: `3px ${e.opensOnly ? 'dashed' : 'solid'} ${bg}`,
  }
}

function EventChip({ event: e }: { event: CourseEvent }) {
  return (
    <div className="rounded-md px-2 py-1 text-xs font-medium truncate" style={eventStyle(e.color, e)}>
      <span className="font-bold">{e.code}</span> <span className="opacity-80">{e.title}</span>
      {e.label && <span className="ml-1 opacity-60">({e.label})</span>}
      {e.notes.length > 0 && <span className="ml-1 text-amber-500">⚠</span>}
    </div>
  )
}

function EventCard({ event: e }: { event: CourseEvent }) {
  return (
    <div className="rounded-md px-3 py-2" style={eventStyle(e.color, e)}>
      <p className="text-xs font-bold mb-0.5">{e.code}{e.estimated && <span className="ml-1.5 font-normal opacity-70">Est.</span>}</p>
      <p className="text-xs text-gray-800 leading-snug break-words">{e.title}</p>
      <p className="text-xs text-gray-500 mt-1">{[e.label, timeRange(e), KIND_NAMES[e.kind], e.choice && 'Choose one'].filter(Boolean).join(' · ')}</p>
      {e.notes.map((n, i) => <p key={i} className="mt-1.5 bg-amber-50 rounded px-1.5 py-1 text-xs text-amber-700 leading-snug">⚠ {n}</p>)}
    </div>
  )
}

const holidayStyle = { backgroundColor: '#F1F5F9', color: '#475569', borderLeft: '3px solid #94A3B8' }
const MAX_CHIPS = 2

function DayCell({ date, day }: { date: string; day?: Day }) {
  const [open, setOpen] = useState(false)
  const isToday = date === today()
  const events = day?.events ?? []
  return (
    <div onClick={day ? () => setOpen(o => !o) : undefined}
      className={`min-w-0 rounded-lg p-1.5 transition-all duration-150 border ${
        !day ? 'hidden sm:block border-transparent' : open ? 'cursor-pointer border-blue-200 bg-blue-50/40' : 'cursor-pointer border-transparent hover:border-gray-200 hover:bg-gray-50'}`}>
      <p className={`text-xs font-medium leading-none mb-1.5 ${isToday ? 'text-blue-600' : 'text-gray-400'}`}>
        {weekdayOf(date).slice(0, 3)} {shortDate(date)}{isToday && ' •'}
      </p>
      <div className="space-y-1">
        {!day && <div className="text-xs text-gray-200">—</div>}
        {day?.holiday && <div className={`rounded-md px-2 py-1 text-xs font-medium ${open ? '' : 'truncate'}`} style={holidayStyle}>{day.holiday}</div>}
        {open ? events.map((e, i) => <EventCard key={i} event={e} />) : events.slice(0, MAX_CHIPS).map((e, i) => <EventChip key={i} event={e} />)}
        {!open && events.length > MAX_CHIPS && <p className="text-xs text-blue-500 px-1 py-0.5">+{events.length - MAX_CHIPS} more</p>}
      </div>
    </div>
  )
}

function WeekRow({ week, days }: { week: Week; days: Map<string, Day> }) {
  const dates = Array.from({ length: 7 }, (_, i) => addDays(week.monday, i))
  const busy = dates.some(d => days.has(d))
  return (
    <div className={`bg-white rounded-xl border overflow-hidden ${week.isBreak ? 'border-slate-300' : busy ? 'border-gray-200 shadow-sm' : 'border-gray-100'}`}>
      <div className={`px-4 py-2 border-b border-gray-100 flex items-center gap-2 ${week.isBreak ? 'bg-slate-100' : 'bg-gray-50'}`}>
        <span className={`text-xs font-semibold ${busy ? 'text-gray-700' : 'text-gray-400'}`}>Week {week.num}</span>
        <span className="text-xs text-gray-400">{shortDate(week.monday)} – {shortDate(week.sunday)}</span>
        {week.isBreak && <span className="ml-auto text-xs font-medium text-slate-500 bg-slate-200 px-2 py-0.5 rounded-full">Term Break</span>}
      </div>
      {/* items-start: a day is only as tall as its content. On phones, days without events are left out. */}
      <div className={`p-4 gap-2 items-start grid-cols-1 sm:grid-cols-7 ${busy ? 'grid' : 'hidden sm:grid'}`}>
        {dates.map(d => <DayCell key={d} date={d} day={days.get(d)} />)}
      </div>
    </div>
  )
}

type Props = { courses: SavedCourse[]; semester: Semester; onChangeCourse: (id: string, changes: CourseChanges) => void }

export default function Calendar({ courses, semester, onChangeCourse }: Props) {
  const weeks = useMemo(() => weeksOf(semester), [semester])
  const days = useMemo(() => {
    const map = new Map<string, Day>()
    for (const [date, holiday] of holidaysOf(semester.year)) map.set(date, { holiday, events: [] })
    for (const { data, selectedSections, color } of courses) {
      for (const event of scheduleOf({ data, selectedSections }, semester).events) {
        if (!map.has(event.date)) map.set(event.date, { events: [] })
        map.get(event.date)!.events.push({ ...event, code: data.course_code ?? '', color })
      }
    }
    return map
  }, [courses, semester])

  const months = [...new Set(weeks.map(w => w.monday.slice(0, 7)))]
  const thisWeek = weeks.find(w => today() >= w.monday && today() <= w.sunday)
  const [month, setMonth] = useState(thisWeek?.monday.slice(0, 7) ?? months[0])
  const active = months.includes(month) ? month : months[0]

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-gray-700">Calendar</h2>
        <span className="text-xs text-gray-400">{weeks.length} weeks</span>
      </div>
      <div className="flex gap-1.5 flex-wrap">
        {months.map(m => (
          <button key={m} onClick={() => setMonth(m)} aria-pressed={m === active}
            className={`px-4 py-1.5 rounded-full text-sm font-medium transition-all border ${
              m === active ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-600 border-gray-200 hover:border-blue-300 hover:text-blue-600'}`}>
            {monthName(`${m}-01`)}
          </button>
        ))}
      </div>
      <div className="space-y-3">
        {weeks.filter(w => w.monday.startsWith(active)).map(w => <WeekRow key={w.num} week={w} days={days} />)}
      </div>
      <UndatedItems courses={courses} semester={semester} onChangeCourse={onChangeCourse} />
    </div>
  )
}
