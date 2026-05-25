import { useState } from 'react'
import { getWeeks, getEventsForWeek, formatDateRange, getDaysInWeek, toDateKey } from '../utils/calendarUtils'

const TYPE_LABELS = {
  assignment: 'Assignment',
  exam: 'Exam',
  quiz: 'Quiz',
  lab: 'Lab',
  other: 'Event',
}

function EventChip({ event, compact }) {
  const label = event.isOpenDate ? 'Open' : event.isDueDate ? 'Due' : ''
  return (
    <div
      className="rounded-md px-2 py-1 text-xs font-medium truncate"
      style={{ backgroundColor: event.courseColor.bg + '22', color: event.courseColor.text, borderLeft: `3px solid ${event.courseColor.bg}` }}
      title={`${event.courseCode} — ${event.title}`}
    >
      <span className="font-bold">{event.courseCode}</span>
      {' '}
      <span className="opacity-80">{event.title}</span>
      {label && <span className="ml-1 opacity-60">({label})</span>}
    </div>
  )
}

function DayColumn({ dateStr, events }) {
  const [expanded, setExpanded] = useState(false)
  const SHOW_COUNT = 2
  const shown = expanded ? events : events.slice(0, SHOW_COUNT)
  const extra = events.length - SHOW_COUNT

  const d = new Date(dateStr + 'T12:00:00')
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  const monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']

  return (
    <div className="min-w-0">
      <div className="text-xs font-medium text-gray-400 mb-1">
        {dayNames[d.getDay()]} {monthNames[d.getMonth()]} {d.getDate()}
      </div>
      <div className="space-y-1">
        {shown.map((ev, i) => (
          <EventChip key={i} event={ev} />
        ))}
        {!expanded && extra > 0 && (
          <button
            onClick={() => setExpanded(true)}
            className="text-xs text-blue-500 hover:text-blue-700 px-2 py-0.5 rounded hover:bg-blue-50 transition-colors"
          >
            + {extra} more
          </button>
        )}
        {expanded && extra > 0 && (
          <button
            onClick={() => setExpanded(false)}
            className="text-xs text-gray-400 hover:text-gray-600 px-2 py-0.5"
          >
            show less
          </button>
        )}
      </div>
    </div>
  )
}

export default function Calendar({ courses }) {
  const weeks = getWeeks(courses)

  if (weeks.length === 0) {
    return (
      <div className="text-center py-8 text-gray-400 text-sm">
        No events found in uploaded outlines.
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold text-gray-700">Calendar</h2>
      {weeks.map(week => {
        const byDay = getEventsForWeek(courses, week.start, week.end)
        const daysWithEvents = Object.keys(byDay).sort()

        if (daysWithEvents.length === 0) return null

        return (
          <div key={week.num} className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-sm">
            <div className="bg-gray-50 px-5 py-3 border-b border-gray-100">
              <span className="font-semibold text-gray-800 text-sm">Week {week.num}</span>
              <span className="text-gray-400 text-xs ml-2">{formatDateRange(week.start, week.end)}</span>
            </div>

            <div className="p-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                {getDaysInWeek(week.start).map(day => {
                  const key = toDateKey(day)
                  const events = byDay[key] || []
                  if (events.length === 0) {
                    return (
                      <div key={key} className="min-w-0">
                        <div className="text-xs font-medium text-gray-300 mb-1">
                          {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][day.getDay()]}{' '}
                          {['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][day.getMonth()]}{' '}
                          {day.getDate()}
                        </div>
                        <div className="text-xs text-gray-200">—</div>
                      </div>
                    )
                  }
                  return <DayColumn key={key} dateStr={key} events={events} />
                })}
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}
