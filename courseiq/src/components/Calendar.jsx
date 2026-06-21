import { useState } from 'react'
import {
  getSemesterWeeks,
  groupWeeksByMonth,
  getEventsForWeek,
  getHolidayEventsForWeek,
  getDaysInWeek,
  formatDateRange,
  toDateKey,
  getUnscheduledAssessments,
} from '../utils/calendarUtils'

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTH_NAMES = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
const TYPE_LABELS = { exam: 'Exam', assignment: 'Assignment', quiz: 'Quiz', lab: 'Lab', other: 'Event' }

function fmt12h(time24) {
  if (!time24) return null
  const [h, m] = time24.split(':').map(Number)
  const period = h >= 12 ? 'PM' : 'AM'
  const hour = h === 0 ? 12 : h > 12 ? h - 12 : h
  return `${hour}:${String(m).padStart(2, '0')} ${period}`
}

function eventLabel(event) {
  if (event.inClass) return 'In class'
  if (event.isOpenDate && event.type === 'lab') return 'Session'
  if (event.isOpenDate && event.isDueDate) return 'Opens & Due'
  if (event.isOpenDate) return 'Opens'
  if (event.isDueDate) return 'Due'
  return ''
}

function Chevron({ open }) {
  return (
    <svg
      className={`w-3 h-3 text-gray-400 flex-shrink-0 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
      fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
    </svg>
  )
}

// Compact single-line chip shown in collapsed state.
// Open-only events use an outlined (hollow) style; due/both use a filled style.
// Computed (pattern-derived) events use reduced opacity.
function EventChipCompact({ event }) {
  if (event.isHoliday) {
    return (
      <div
        className="rounded-md px-2 py-1 text-xs font-medium truncate"
        style={{ backgroundColor: '#F1F5F9', color: '#475569', borderLeft: '3px solid #94A3B8' }}
      >
        {event.title}
      </div>
    )
  }

  const label = eventLabel(event)
  const isOpenOnly = event.isOpenDate && !event.isDueDate
  const color = event.courseColor

  // Opens → dashed outline. Due/both → solid. Computed only affects opacity, never the border style.
  const style = isOpenOnly
    ? {
        backgroundColor: color.bg + '0D',
        color: color.text,
        border: `1px dashed ${color.bg}`,
        borderLeft: `3px dashed ${color.bg}`,
        opacity: event.isComputed ? 0.6 : 1,
      }
    : {
        backgroundColor: color.bg + '22',
        color: color.text,
        borderLeft: `3px solid ${color.bg}`,
        opacity: event.isComputed ? 0.6 : 1,
      }

  return (
    <div className="rounded-md px-2 py-1 text-xs font-medium truncate" style={style}>
      <span className="font-bold">{event.courseCode}</span>{' '}
      <span className="opacity-80">{event.title}</span>
      {event.isComputed && <span className="ml-1 opacity-50">~</span>}
      {label && <span className="ml-1 opacity-60">({label})</span>}
      {event.dayMismatch   && <span className="ml-1 text-amber-500">⚠</span>}
      {event.breakMismatch && <span className="ml-1 text-slate-400">🚫</span>}
    </div>
  )
}

// Expanded card shown when the day cell is open — full title, type badge, open/due pill.
// Computed (pattern-derived) events use dashed border and an "Est." badge.
function EventCard({ event }) {
  if (event.isHoliday) {
    return (
      <div
        className="rounded-md px-3 py-2"
        style={{ backgroundColor: '#F1F5F9', borderLeft: '3px solid #94A3B8' }}
      >
        <p className="text-xs font-semibold text-slate-400 mb-0.5">Holiday</p>
        <p className="text-xs font-medium text-slate-700">{event.title}</p>
      </div>
    )
  }

  const label = eventLabel(event)
  const typeLabel = TYPE_LABELS[event.type] || 'Event'
  const isOpenOnly = event.isOpenDate && !event.isDueDate
  const color = event.courseColor
  // Opens → dashed. Due/both → solid. Computed only affects opacity.
  const borderStyle = isOpenOnly ? 'dashed' : 'solid'

  const cardStyle = isOpenOnly
    ? {
        backgroundColor: color.bg + '0D',
        border: `1px ${borderStyle} ${color.bg}`,
        borderLeft: `3px ${borderStyle} ${color.bg}`,
        opacity: event.isComputed ? 0.75 : 1,
      }
    : {
        backgroundColor: color.bg + '18',
        borderLeft: `3px ${borderStyle} ${color.bg}`,
        opacity: event.isComputed ? 0.75 : 1,
      }

  const pillStyle = isOpenOnly
    ? { backgroundColor: 'transparent', border: `1px solid ${color.bg}`, color: color.text }
    : { backgroundColor: color.bg + '30', color: color.text }

  return (
    <div className="rounded-md px-3 py-2" style={cardStyle}>
      <p className="text-xs font-bold mb-0.5" style={{ color: color.text }}>
        {event.courseCode}
        {event.isComputed && (
          <span className="ml-1.5 text-xs font-normal opacity-60">Est.</span>
        )}
      </p>
      <p className="text-xs text-gray-800 leading-snug break-words">{event.title}</p>
      <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
        {label && (
          <span className="text-xs font-semibold px-1.5 py-0.5 rounded-full" style={pillStyle}>
            {label}
          </span>
        )}
        {event.time && (
          <span className="text-xs text-gray-500">{fmt12h(event.time)}</span>
        )}
        <span className="text-xs text-gray-400">{typeLabel}</span>
      </div>
      {event.dayMismatch && (
        <div className="flex items-start gap-1 mt-1.5 bg-amber-50 rounded px-1.5 py-1">
          <span className="text-amber-500 text-xs flex-shrink-0">⚠</span>
          <span className="text-xs text-amber-700 leading-snug">{event.dayMismatchNote}</span>
        </div>
      )}
      {event.breakMismatch && (
        <div className="flex items-start gap-1 mt-1.5 bg-slate-100 rounded px-1.5 py-1">
          <span className="text-slate-400 text-xs flex-shrink-0">🚫</span>
          <span className="text-xs text-slate-600 leading-snug">{event.breakMismatchNote}</span>
        </div>
      )}
    </div>
  )
}

function DayCell({ day, events }) {
  const [open, setOpen] = useState(false)
  const hasEvents = events.length > 0
  const isToday = toDateKey(day) === toDateKey(new Date())
  const isWeekend = day.getDay() === 0 || day.getDay() === 6
  const COMPACT_MAX = 2

  return (
    <div
      onClick={hasEvents ? () => setOpen(o => !o) : undefined}
      className={[
        'min-w-0 rounded-lg p-1.5 transition-all duration-150 select-none',
        hasEvents
          ? open
            ? 'border border-blue-200 bg-blue-50/40 cursor-pointer'
            : 'border border-transparent hover:border-gray-200 hover:bg-gray-50 cursor-pointer'
          : 'border border-transparent',
      ].join(' ')}
    >
      {/* Day label row */}
      <div className="flex items-center justify-between mb-1.5">
        <span className={`text-xs font-medium leading-none ${
          isToday ? 'text-blue-600' : isWeekend ? 'text-gray-300' : 'text-gray-400'
        }`}>
          {DAY_NAMES[day.getDay()]} {MONTH_NAMES[day.getMonth()]} {day.getDate()}
          {isToday && <span className="ml-1">•</span>}
        </span>
        {hasEvents && <Chevron open={open} />}
      </div>

      {/* Event content */}
      <div className="space-y-1">
        {!hasEvents && (
          <div className="text-xs text-gray-200">—</div>
        )}
        {hasEvents && !open && (
          <>
            {events.slice(0, COMPACT_MAX).map((ev, i) => (
              <EventChipCompact key={i} event={ev} />
            ))}
            {events.length > COMPACT_MAX && (
              <p className="text-xs text-blue-500 px-1 py-0.5">
                +{events.length - COMPACT_MAX} more
              </p>
            )}
          </>
        )}
        {hasEvents && open && (
          events.map((ev, i) => <EventCard key={i} event={ev} />)
        )}
      </div>
    </div>
  )
}

function WeekRow({ week, courses, semester }) {
  const courseByDay  = getEventsForWeek(courses, week.start, week.end)
  const holidayByDay = getHolidayEventsForWeek(week.start.getFullYear(), week.start, week.end)

  // Merge: holidays pinned to the top of each day's list
  const allKeys = new Set([...Object.keys(holidayByDay), ...Object.keys(courseByDay)])
  const byDay = {}
  allKeys.forEach(k => {
    byDay[k] = [...(holidayByDay[k] || []), ...(courseByDay[k] || [])]
  })

  const days = getDaysInWeek(week.start)
  const hasEvents = Object.keys(byDay).length > 0

  // A week is a term break week when its Monday falls inside the break range.
  // Using the Monday (not any-day overlap) prevents a Sunday that's the first
  // day of a break from incorrectly tagging the previous week.
  const isTermBreak = !!(
    semester?.termBreakStart &&
    semester?.termBreakEnd &&
    toDateKey(week.start) >= semester.termBreakStart &&
    toDateKey(week.start) <= semester.termBreakEnd
  )

  return (
    <div className={`bg-white rounded-xl border overflow-hidden ${
      isTermBreak ? 'border-slate-300' :
      hasEvents   ? 'border-gray-200 shadow-sm' : 'border-gray-100'
    }`}>
      <div className={`px-4 py-2 border-b flex items-center gap-2 ${
        isTermBreak ? 'bg-slate-100 border-slate-200' :
        hasEvents   ? 'bg-gray-50 border-gray-100'    : 'bg-gray-50/50 border-gray-100'
      }`}>
        <span className={`text-xs font-semibold ${
          isTermBreak ? 'text-slate-500' :
          hasEvents   ? 'text-gray-700'  : 'text-gray-400'
        }`}>
          Week {week.num}
        </span>
        <span className="text-xs text-gray-400">{formatDateRange(week.start, week.end)}</span>
        {isTermBreak && (
          <span className="ml-auto text-xs font-medium text-slate-500 bg-slate-200 px-2 py-0.5 rounded-full">
            Term Break
          </span>
        )}
      </div>
      {/* items-start: each cell is only as tall as its content;
          the grid row auto-expands to the tallest open cell, pushing subsequent rows down */}
      <div className={`p-4 grid grid-cols-7 gap-2 items-start${isTermBreak ? ' bg-slate-50/60' : ''}`}>
        {days.map(day => {
          const key = toDateKey(day)
          return <DayCell key={key} day={day} events={byDay[key] || []} />
        })}
      </div>
    </div>
  )
}

const TYPE_LABELS_FULL = { exam: 'Exam', assignment: 'Assignment', quiz: 'Quiz', lab: 'Lab', other: 'Event' }

const EMPTY_DATE_FORM = { openDate: '', openTime: '', closeDate: '', closeTime: '', hasOpenDate: false }

function getDateEntryVariant(item) {
  if (item.in_class) return 'A'
  if (item.type === 'lab') return 'B'
  return 'C'
}

export function UnscheduledSection({ courses, onSelectSection, onSetAnchor, onProvideDate, onEnterDates }) {
  const items = getUnscheduledAssessments(courses)
  const [expandedKey, setExpandedKey] = useState(null)
  const [inputDate, setInputDate] = useState('')
  const [dateForm, setDateForm] = useState(EMPTY_DATE_FORM)

  if (items.length === 0) return null

  const toggleExpand = (key) => {
    setExpandedKey(prev => prev === key ? null : key)
    setInputDate('')
    setDateForm(EMPTY_DATE_FORM)
  }

  const handleSaveEnterDates = (item) => {
    const variant = getDateEntryVariant(item)
    let payload
    if (variant === 'A') {
      payload = {
        open_date:  dateForm.openDate  || null,
        open_time:  dateForm.openTime  || null,
        close_date: dateForm.openDate  || null,
        close_time: dateForm.openTime  || null,
      }
    } else if (variant === 'B') {
      payload = {
        open_date:  dateForm.openDate  || null,
        open_time:  dateForm.openTime  || null,
        close_date: dateForm.closeDate || dateForm.openDate || null,
        close_time: dateForm.closeTime || null,
      }
    } else {
      payload = {
        open_date:  dateForm.hasOpenDate ? (dateForm.openDate || null) : null,
        open_time:  dateForm.hasOpenDate ? (dateForm.openTime || null) : null,
        close_date: dateForm.closeDate || null,
        close_time: dateForm.closeTime || null,
      }
    }
    onEnterDates?.(item, payload)
    setExpandedKey(null)
    setDateForm(EMPTY_DATE_FORM)
  }

  const handleSave = (item) => {
    if (!inputDate) return
    if (item.awaiting_user_anchor) {
      onSetAnchor?.(item, inputDate)
    } else {
      onProvideDate?.(item, inputDate)
    }
    setExpandedKey(null)
    setInputDate('')
  }

  return (
    <div className="bg-gray-50 border border-gray-200 rounded-xl p-5">
      <div className="flex items-center gap-2 mb-3">
        <h3 className="font-semibold text-gray-700 text-sm">Unscheduled Assessments</h3>
        <span className="text-xs text-gray-400 bg-gray-200 rounded-full px-2 py-0.5">{items.length}</span>
      </div>
      <p className="text-xs text-gray-500 mb-3">
        These items are listed in your outline but have no dates yet. Check D2L or the UofC exam schedule.
      </p>
      <div className="space-y-2">
        {items.map((a, i) => {
          const itemKey = `${a.courseId}__${a.name}`
          const isExpanded = expandedKey === itemKey

          let actionBtn = null
          let expandedContent = null

          if (a.awaiting_section) {
            actionBtn = (
              <span className="text-xs text-orange-500 flex-shrink-0">
                Pending
                {onSelectSection && (
                  <button
                    onClick={onSelectSection}
                    className="ml-1 underline font-medium hover:text-orange-700"
                  >
                    — select section
                  </button>
                )}
              </span>
            )
          } else if (a.awaiting_user_anchor && onSetAnchor) {
            actionBtn = (
              <button
                onClick={() => toggleExpand(itemKey)}
                className="text-xs text-indigo-500 underline font-medium hover:text-indigo-700 flex-shrink-0"
              >
                {isExpanded ? 'Cancel' : 'Set start date'}
              </button>
            )
            if (isExpanded) {
              expandedContent = (
                <div className="mt-2.5 ml-5 flex items-center gap-2 flex-wrap">
                  <p className="text-xs text-gray-500 w-full">
                    When does the first one open? Enter the date from D2L:
                  </p>
                  <input
                    type="date"
                    value={inputDate}
                    onChange={e => setInputDate(e.target.value)}
                    className="border border-gray-300 rounded-lg px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  />
                  <button
                    onClick={() => handleSave(a)}
                    disabled={!inputDate}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                      inputDate ? 'bg-indigo-600 text-white hover:bg-indigo-700' : 'bg-gray-200 text-gray-400 cursor-not-allowed'
                    }`}
                  >
                    Schedule
                  </button>
                </div>
              )
            }
          } else if (a.awaiting_actual_date && onProvideDate) {
            actionBtn = (
              <button
                onClick={() => toggleExpand(itemKey)}
                className="text-xs text-amber-600 underline font-medium hover:text-amber-800 flex-shrink-0"
              >
                {isExpanded ? 'Cancel' : 'Enter date'}
              </button>
            )
            if (isExpanded) {
              expandedContent = (
                <div className="mt-2.5 ml-5 flex items-center gap-2 flex-wrap">
                  <p className="text-xs text-gray-500 w-full">
                    Outline says "no later than {a.open_date}" — enter the confirmed date from D2L:
                  </p>
                  <input
                    type="date"
                    value={inputDate}
                    onChange={e => setInputDate(e.target.value)}
                    className="border border-gray-300 rounded-lg px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-amber-400"
                  />
                  <button
                    onClick={() => handleSave(a)}
                    disabled={!inputDate}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                      inputDate ? 'bg-amber-600 text-white hover:bg-amber-700' : 'bg-gray-200 text-gray-400 cursor-not-allowed'
                    }`}
                  >
                    Confirm
                  </button>
                </div>
              )
            }
          } else if (a.awaiting_close_date && onProvideDate) {
            actionBtn = (
              <button
                onClick={() => toggleExpand(itemKey)}
                className="text-xs text-teal-600 underline font-medium hover:text-teal-800 flex-shrink-0"
              >
                {isExpanded ? 'Cancel' : 'Enter due date'}
              </button>
            )
            if (isExpanded) {
              expandedContent = (
                <div className="mt-2.5 ml-5 flex items-center gap-2 flex-wrap">
                  <p className="text-xs text-gray-500 w-full">
                    Due date not stated in outline — enter it from D2L when announced:
                  </p>
                  <input
                    type="date"
                    value={inputDate}
                    onChange={e => setInputDate(e.target.value)}
                    className="border border-gray-300 rounded-lg px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-teal-400"
                  />
                  <button
                    onClick={() => handleSave(a)}
                    disabled={!inputDate}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                      inputDate ? 'bg-teal-600 text-white hover:bg-teal-700' : 'bg-gray-200 text-gray-400 cursor-not-allowed'
                    }`}
                  >
                    Add to calendar
                  </button>
                </div>
              )
            }
          } else if (a.needs_semester_start) {
            actionBtn = <span className="text-xs text-blue-500 flex-shrink-0">awaiting semester dates</span>
          } else if (a.date_source === 'unknown' && onEnterDates) {
            const variant = getDateEntryVariant(a)
            actionBtn = (
              <button
                onClick={() => toggleExpand(itemKey)}
                className="text-xs text-violet-500 underline font-medium hover:text-violet-700 flex-shrink-0"
              >
                {isExpanded ? 'Cancel' : 'Enter dates'}
              </button>
            )
            if (isExpanded) {
              const inputCls = 'border border-gray-300 rounded-lg px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-violet-400'
              const sectionLabel = cls => <p className="text-xs text-gray-400 mb-1">{cls}</p>

              const canSave = variant === 'A' ? !!dateForm.openDate
                : variant === 'B' ? !!dateForm.openDate
                : !!dateForm.closeDate

              expandedContent = (
                <div className="mt-2.5 ml-5 space-y-3">
                  {variant === 'A' && (
                    <>
                      <p className="text-xs text-gray-500">When does it take place? (from D2L)</p>
                      <div className="flex items-center gap-2 flex-wrap">
                        <input type="date" value={dateForm.openDate}
                          onChange={e => setDateForm(f => ({ ...f, openDate: e.target.value }))}
                          className={inputCls} />
                        <input type="time" value={dateForm.openTime}
                          onChange={e => setDateForm(f => ({ ...f, openTime: e.target.value }))}
                          className={inputCls} />
                      </div>
                    </>
                  )}

                  {variant === 'B' && (
                    <>
                      <p className="text-xs text-gray-500">Enter from D2L:</p>
                      <div>
                        {sectionLabel('Session')}
                        <div className="flex gap-2 flex-wrap">
                          <input type="date" value={dateForm.openDate}
                            onChange={e => setDateForm(f => ({ ...f, openDate: e.target.value, closeDate: f.closeDate || e.target.value }))}
                            className={inputCls} />
                          <input type="time" value={dateForm.openTime}
                            onChange={e => setDateForm(f => ({ ...f, openTime: e.target.value }))}
                            className={inputCls} />
                        </div>
                      </div>
                      <div>
                        {sectionLabel('Submission due')}
                        <div className="flex gap-2 flex-wrap">
                          <input type="date" value={dateForm.closeDate || dateForm.openDate}
                            onChange={e => setDateForm(f => ({ ...f, closeDate: e.target.value }))}
                            className={inputCls} />
                          <input type="time" value={dateForm.closeTime}
                            onChange={e => setDateForm(f => ({ ...f, closeTime: e.target.value }))}
                            className={inputCls} />
                        </div>
                      </div>
                    </>
                  )}

                  {variant === 'C' && (
                    <>
                      <p className="text-xs text-gray-500">Enter from D2L:</p>
                      <div>
                        {sectionLabel('Due')}
                        <div className="flex gap-2 flex-wrap">
                          <input type="date" value={dateForm.closeDate}
                            onChange={e => setDateForm(f => ({ ...f, closeDate: e.target.value }))}
                            className={inputCls} />
                          <input type="time" value={dateForm.closeTime}
                            onChange={e => setDateForm(f => ({ ...f, closeTime: e.target.value }))}
                            className={inputCls} />
                        </div>
                      </div>
                      <label className="flex items-center gap-2 text-xs text-gray-500 cursor-pointer select-none">
                        <input type="checkbox" checked={dateForm.hasOpenDate}
                          onChange={e => setDateForm(f => ({ ...f, hasOpenDate: e.target.checked }))}
                          className="rounded" />
                        Also has an open / available date
                      </label>
                      {dateForm.hasOpenDate && (
                        <div>
                          {sectionLabel('Opens')}
                          <div className="flex gap-2 flex-wrap">
                            <input type="date" value={dateForm.openDate}
                              onChange={e => setDateForm(f => ({ ...f, openDate: e.target.value }))}
                              className={inputCls} />
                            <input type="time" value={dateForm.openTime}
                              onChange={e => setDateForm(f => ({ ...f, openTime: e.target.value }))}
                              className={inputCls} />
                          </div>
                        </div>
                      )}
                    </>
                  )}

                  <button
                    onClick={() => handleSaveEnterDates(a)}
                    disabled={!canSave}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                      canSave ? 'bg-violet-600 text-white hover:bg-violet-700' : 'bg-gray-200 text-gray-400 cursor-not-allowed'
                    }`}
                  >
                    Save to calendar
                  </button>
                </div>
              )
            }
          }

          const isFinalExam = a.type === 'exam' && /final/i.test(a.name)

          return (
            <div
              key={i}
              className="bg-white rounded-lg px-3 py-2.5 border border-gray-200"
            >
              <div className="flex items-center gap-3">
                <div
                  className="w-2 h-2 rounded-full flex-shrink-0"
                  style={{ backgroundColor: a.courseColor?.bg || '#9CA3AF' }}
                />
                <span className="text-xs font-semibold text-gray-500 flex-shrink-0">{a.courseCode}</span>
                <span className="text-sm text-gray-800 flex-1 min-w-0 truncate">{a.name}</span>
                <span className="text-xs text-gray-400 flex-shrink-0">
                  {TYPE_LABELS_FULL[a.type] || 'Event'}
                </span>
                {actionBtn}
              </div>
              {isFinalExam && (
                <p className="text-xs text-blue-500 mt-1 ml-5">
                  Date posted by the Registrar&apos;s Office — check the UofC exam schedule.
                </p>
              )}
              {!isFinalExam && a.date_hint && (
                <p className="text-xs text-gray-400 mt-1 ml-5">{a.date_hint}</p>
              )}
              {expandedContent}
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default function Calendar({ courses, semester }) {
  const weeks = getSemesterWeeks(semester)
  const monthGroups = groupWeeksByMonth(weeks)
  const [activeMonthKey, setActiveMonthKey] = useState(null)

  if (!semester) {
    return (
      <div className="text-center py-8 text-gray-400 text-sm">
        Select a semester to view the calendar.
      </div>
    )
  }

  if (weeks.length === 0) {
    return (
      <div className="text-center py-8 text-gray-400 text-sm">
        No weeks found for this semester.
      </div>
    )
  }

  const activeGroup = monthGroups.find(g => g.key === activeMonthKey) ?? monthGroups[0]

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-gray-700">Calendar</h2>
        <span className="text-xs text-gray-400">{weeks.length} weeks total</span>
      </div>

      {/* Month tabs */}
      <div className="flex gap-1.5 flex-wrap">
        {monthGroups.map(group => {
          const isActive = group.key === activeGroup.key
          return (
            <button
              key={group.key}
              onClick={() => setActiveMonthKey(group.key)}
              className={`px-4 py-1.5 rounded-full text-sm font-medium transition-all border ${
                isActive
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-gray-600 border-gray-200 hover:border-blue-300 hover:text-blue-600'
              }`}
            >
              {group.label}
            </button>
          )
        })}
      </div>

      {/* Weeks */}
      <div className="space-y-3">
        {activeGroup.weeks.map(week => (
          <WeekRow key={week.num} week={week} courses={courses} semester={semester} />
        ))}
      </div>

      {/* TBD / unscheduled items */}
      <UnscheduledSection courses={courses} />
    </div>
  )
}
