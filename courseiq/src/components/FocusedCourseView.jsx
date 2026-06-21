import { useState } from 'react'
import Calendar from './Calendar'
import { UnscheduledSection } from './Calendar'
import { SectionPicker } from './CourseUpload'
import GradeCalculator from './GradeCalculator'
import { getCourseCalendarEvents, getUnscheduledAssessments, dateToSemesterWeek, toDateKey } from '../utils/calendarUtils'

const MONTH_NAMES = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']

function InfoRow({ label, value }) {
  if (!value) return null
  return (
    <div className="flex flex-col sm:flex-row sm:gap-4">
      <span className="text-xs font-medium text-gray-400 sm:w-28 flex-shrink-0 mt-0.5">{label}</span>
      <span className="text-sm text-gray-800">{value}</span>
    </div>
  )
}

function formatDate(dateStr) {
  if (!dateStr) return ''
  const d = new Date(dateStr + 'T12:00:00')
  if (isNaN(d.getTime())) return dateStr
  const days = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat']
  return `${days[d.getDay()]}, ${MONTH_NAMES[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`
}

function fmt12h(time24) {
  if (!time24) return null
  const [h, m] = time24.split(':').map(Number)
  const period = h >= 12 ? 'PM' : 'AM'
  const hour = h === 0 ? 12 : h > 12 ? h - 12 : h
  return `${hour}:${String(m).padStart(2, '0')} ${period}`
}

const TYPE_COLORS = {
  exam:       { bg: '#FEE2E2', text: '#991B1B', label: 'Exam' },
  assignment: { bg: '#DBEAFE', text: '#1E40AF', label: 'Assignment' },
  quiz:       { bg: '#FEF9C3', text: '#854D0E', label: 'Quiz' },
  lab:        { bg: '#D1FAE5', text: '#065F46', label: 'Lab' },
  other:      { bg: '#F3F4F6', text: '#374151', label: 'Event' },
}

// Removes the named assessment and renumbers siblings that share the same name
// prefix (e.g. deleting "Lab Assignment 3" renumbers 4→3, 5→4, …).
// Also repairs derived close_date chains after deletion.
function deleteAndRenumber(assessments, nameToDelete) {
  const remaining = assessments.filter(a => a.name !== nameToDelete)
  const m = /^([\s\S]+?)(\d+)$/.exec(nameToDelete)
  if (!m) return remaining   // no trailing number — plain delete, no renumbering

  const prefix  = m[1]
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const sibRe   = new RegExp(`^${escaped}(\\d+)$`)

  const siblings = remaining
    .filter(a => sibRe.test(a.name))
    .sort((a, b) => parseInt(sibRe.exec(a.name)[1]) - parseInt(sibRe.exec(b.name)[1]))

  if (siblings.length === 0) return remaining

  const anyDerived = siblings.some(a => a.close_date_derived)
  const updates    = new Map()

  siblings.forEach((a, i) => {
    const newName  = `${prefix}${i + 1}`
    let close_date = a.close_date

    if (anyDerived && a.close_date_derived) {
      const isLast   = i === siblings.length - 1
      const nextOpen = !isLast ? siblings[i + 1]?.open_date : null
      if (isLast) {
        close_date = null
      } else if (nextOpen) {
        const d = new Date(nextOpen + 'T12:00:00')
        d.setDate(d.getDate() - 1)
        close_date = toDateKey(d)
      }
    }

    updates.set(a.name, { ...a, name: newName, close_date })
  })

  return remaining.map(a => updates.get(a.name) ?? a)
}

function EventRow({ event, onDeleteRequest, confirmDeleteName, onDeleteConfirm, onDeleteCancel }) {
  const tc = TYPE_COLORS[event.type] || TYPE_COLORS.other
  const tag = event.inClass ? 'In class'
    : event.isOpenDate && event.type === 'lab' ? 'Session'
    : event.isOpenDate && event.isDueDate ? 'Opens & Due'
    : event.isOpenDate ? 'Opens'
    : event.isDueDate ? 'Due'
    : ''
  const timeStr = fmt12h(event.time)
  return (
    <div className="py-2.5 border-b border-gray-50 last:border-0">
      <div className="flex items-center gap-3">
        <div className="w-36 flex-shrink-0">
          <p className="text-xs font-semibold text-gray-700">{formatDate(event.date)}</p>
          {timeStr && <p className="text-xs text-gray-400 mt-0.5">{timeStr}</p>}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm text-gray-800 truncate">{event.title}</p>
        </div>
        <div className="flex items-center gap-1.5 flex-shrink-0">
          {event.conditional && (
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-purple-100 text-purple-700">
              Choose one
            </span>
          )}
          {tag && (
            <span className="text-xs text-gray-400 font-medium">{tag}</span>
          )}
          {event.isEstimated && (
            <span className="text-xs text-indigo-400 font-medium" title="Estimated — verify on D2L">~est.</span>
          )}
          <span
            className="text-xs font-semibold px-2 py-0.5 rounded-full"
            style={{ backgroundColor: tc.bg, color: tc.text }}
          >
            {tc.label}
          </span>
          {confirmDeleteName === event.title ? (
            <span className="flex items-center gap-1 ml-1">
              <span className="text-xs text-gray-400">Remove?</span>
              <button onClick={onDeleteConfirm} className="text-xs font-semibold text-red-500 hover:text-red-700 transition-colors px-1">Yes</button>
              <button onClick={onDeleteCancel}  className="text-xs text-gray-400 hover:text-gray-600 transition-colors px-1">No</button>
            </span>
          ) : (
            <button
              onClick={() => onDeleteRequest?.(event.title)}
              className="ml-1 text-gray-300 hover:text-red-400 text-base font-bold leading-none transition-colors"
              title="Remove this assessment"
            >
              ×
            </button>
          )}
        </div>
      </div>
      {event.dayMismatch && (
        <div className="flex items-center gap-1.5 mt-1 ml-[9.5rem] pl-3">
          <span className="text-amber-500 text-xs">⚠</span>
          <span className="text-xs text-amber-600">{event.dayMismatchNote}</span>
        </div>
      )}
      {event.breakMismatch && (
        <div className="flex items-center gap-1.5 mt-1 ml-[9.5rem] pl-3">
          <span className="text-slate-400 text-xs">🚫</span>
          <span className="text-xs text-slate-500">{event.breakMismatchNote}</span>
        </div>
      )}
      {event.closeIsRelative && event.isDueDate && !event.isOpenDate && (
        <div className="flex items-center gap-1.5 mt-1 ml-[9.5rem] pl-3">
          <span className="text-gray-400 text-xs">↩</span>
          <span className="text-xs text-gray-400">Due date derived from the next lab&apos;s opening date — verify on D2L</span>
        </div>
      )}
      {event.openUpperBound && event.isDueDate && !event.isOpenDate && (
        <div className="flex items-center gap-1.5 mt-1 ml-[9.5rem] pl-3">
          <span className="text-gray-400 text-xs">○</span>
          <span className="text-xs text-gray-400">Opens: available by {formatDate(event.openUpperBound)} — check D2L for exact date</span>
        </div>
      )}
    </div>
  )
}


export default function FocusedCourseView({ course, onBack, onUpdateCourse, semester }) {
  const [tab, setTab] = useState('info')
  const [showSectionPicker, setShowSectionPicker] = useState(false)
  const [confirmDeleteName, setConfirmDeleteName] = useState(null)
  const { color } = course

  const courseHasPendingSections = getUnscheduledAssessments([course]).some(a => a.awaiting_section)

  const handleSetAnchor = (item, anchorDate) => {
    if (!semester?.firstDayOfClasses || !anchorDate) return
    const weekNum = dateToSemesterWeek(anchorDate, semester.firstDayOfClasses)
    const updatedCourse = {
      ...course,
      assessments: course.assessments.map(a =>
        a.name === item.name && a.awaiting_user_anchor
          ? { ...a, _userAnchorWeek: weekNum, awaiting_user_anchor: false }
          : a
      ),
    }
    onUpdateCourse?.(updatedCourse)
  }

  const handleEnterDates = (item, datesObj) => {
    const updatedAssessments = course.assessments.map(a =>
      a.name === item.name && a.date_source === 'unknown'
        ? {
            ...a,
            date_source:  'explicit',
            open_date:    datesObj.open_date  || null,
            open_time:    datesObj.open_time  || null,
            close_date:   datesObj.close_date || null,
            close_time:   datesObj.close_time || null,
            _userEntered: true,
          }
        : a
    )
    onUpdateCourse?.({ ...course, assessments: updatedAssessments })
  }

  const handleProvideDate = (item, dateStr) => {
    if (!dateStr) return
    let updatedAssessments
    if (item.awaiting_actual_date) {
      // Student confirmed the real date for a bounded "no later than" open date
      updatedAssessments = course.assessments.map(a =>
        a.name === item.name
          ? { ...a, open_date: dateStr, open_date_qualifier: null }
          : a
      )
    } else if (item.awaiting_close_date) {
      // Student is providing the missing due date for the last item in a relative sequence
      updatedAssessments = course.assessments.map(a =>
        a.name === item._sourceName && a.close_date_derived && !a.close_date
          ? { ...a, close_date: dateStr }
          : a
      )
    } else {
      return
    }
    onUpdateCourse?.({ ...course, assessments: updatedAssessments })
  }

  const handleDeleteRequest = (title) => setConfirmDeleteName(title)
  const handleDeleteCancel  = ()      => setConfirmDeleteName(null)
  const handleDeleteConfirm = () => {
    if (!confirmDeleteName || !course.assessments) return
    const newAssessments = deleteAndRenumber(course.assessments, confirmDeleteName)
    setConfirmDeleteName(null)
    onUpdateCourse?.({ ...course, assessments: newAssessments })
  }

  // Lecture sections are L-prefixed or the special "ALL" marker
  const lectureSections = (course.sections || []).filter(s => {
    const code = (s.section || '').toUpperCase()
    return code === '' || code === 'ALL' || code.startsWith('L')
  })
  // Count unique section codes — two entries with the same code are co-instructors,
  // not separate sections the student needs to choose between.
  const uniqueLectureCodes = new Set(lectureSections.map(s => s.section))
  const hasMultipleLectureSections = uniqueLectureCodes.size > 1

  // Derive all instructors for the current section (handles co-instructor courses).
  // Primary instructor comes from the section entry; additional ones from coInstructors[].
  const selectedSection = course.selectedSections?.Lecture ?? course.sections?.[0] ?? null
  const lectureInstructor = selectedSection?.instructor ?? course.instructor ?? null
  const coInstructors = (selectedSection?.coInstructors || []).filter(c => c?.name)

  // Build semester object from course's own fields for the Calendar tab
  const courseSemester = course.semester && course.year
    ? { season: course.semester, year: course.year }
    : null

  const TABS = [
    { id: 'info', label: 'Info & Grades' },
    { id: 'calculator', label: 'Grade Calculator' },
    { id: 'calendar', label: 'Course Calendar' },
  ]

  const sortedEvents = getCourseCalendarEvents(course)
    .filter(e => e.date)
    .sort((a, b) => a.date.localeCompare(b.date))

  return (
    <div className="min-h-screen bg-gray-50">
      <div style={{ backgroundColor: color.bg }} className="text-white">
        <div className="max-w-4xl mx-auto px-6 pt-6 pb-0">
          <button
            onClick={onBack}
            className="text-white/70 hover:text-white text-sm mb-4 flex items-center gap-1"
          >
            ← Back to dashboard
          </button>
          <div className="mb-4">
            <div className="flex items-center gap-2 flex-wrap mb-0.5">
              <p className="text-white/70 text-sm font-medium">{course.courseCode}</p>
              {course.deliveryMode && (
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-white/20 text-white">
                  {course.deliveryMode}
                </span>
              )}
            </div>
            <h1 className="text-2xl font-bold">{course.courseName}</h1>
            <p className="text-white/70 text-sm mt-1">
              {course.semester} {course.year} · {
                [lectureInstructor, ...coInstructors].filter(i => i?.name).map(i => i.name).join(', ')
                || 'Unknown instructor'
              }
            </p>
          </div>

          <div className="flex gap-1 -mb-px">
            {TABS.map(t => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`px-4 py-2 rounded-t-lg text-sm font-medium transition-colors ${
                  tab === t.id
                    ? 'bg-gray-50 text-gray-900'
                    : 'text-white/70 hover:text-white hover:bg-white/10'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-6 py-8">
        {tab === 'info' && (
          <div className="space-y-6">
            {/* Passing requirements — always shown */}
            <div className="bg-amber-50 border border-amber-300 rounded-2xl p-5 flex gap-3">
              <span className="text-amber-500 text-xl flex-shrink-0">⚠</span>
              <div>
                <p className="font-semibold text-amber-800 mb-1">Passing Requirements</p>
                {(course.passingRequirements || []).length > 0 ? (
                  <ul className="space-y-1">
                    {course.passingRequirements.map((req, i) => (
                      <li key={i} className="text-sm text-amber-700">{req}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-amber-700">None specified in outline.</p>
                )}
              </div>
            </div>

            {/* Two-column layout */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Instructor & TAs */}
              <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
                <h2 className="font-semibold text-gray-900 mb-4">Instructor</h2>
                {hasMultipleLectureSections && !course.selectedSections?.Lecture ? (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
                    <p className="text-sm font-medium text-amber-800 mb-1">Multiple lecture sections</p>
                    <p className="text-xs text-amber-700 mb-3">
                      Select your lecture section to see your instructor's contact info.
                    </p>
                    <button
                      onClick={() => setShowSectionPicker(true)}
                      className="text-xs font-semibold text-amber-700 underline hover:text-amber-900"
                    >
                      Select my section →
                    </button>
                  </div>
                ) : (
                  <div>
                    <div className="space-y-2">
                      <InfoRow label="Name" value={lectureInstructor?.name} />
                      <InfoRow label="Email" value={lectureInstructor?.email} />
                      <InfoRow label="Office" value={lectureInstructor?.office} />
                      <InfoRow label="Office Hours" value={lectureInstructor?.officeHours} />
                    </div>
                    {coInstructors.map((co, i) => (
                      <div key={i} className="mt-4 pt-4 border-t border-gray-100 space-y-2">
                        <InfoRow label="Name" value={co.name} />
                        <InfoRow label="Email" value={co.email} />
                        <InfoRow label="Office" value={co.office} />
                        <InfoRow label="Office Hours" value={co.officeHours} />
                      </div>
                    ))}
                  </div>
                )}

                {(course.teachingAssistants || []).length > 0 && (
                  <div className="mt-5 pt-5 border-t border-gray-100">
                    <h3 className="font-semibold text-gray-700 mb-3 text-sm">Teaching Assistants</h3>
                    <div className="space-y-2">
                      {course.teachingAssistants.map((ta, i) => (
                        <div key={i} className="flex items-center gap-3">
                          <div
                            className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold text-white flex-shrink-0"
                            style={{ backgroundColor: color.bg }}
                          >
                            {(ta.name || '?')[0].toUpperCase()}
                          </div>
                          <div>
                            <p className="text-sm font-medium text-gray-800">{ta.name}</p>
                            {ta.email && <p className="text-xs text-gray-500">{ta.email}</p>}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Grading breakdown */}
              <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
                <h2 className="font-semibold text-gray-900 mb-4">Grade Breakdown</h2>
                <div className="space-y-3">
                  {(course.gradingComponents || []).map((comp, i) => (
                    <div key={i}>
                      <div className="flex justify-between items-center mb-1">
                        <span className="text-sm text-gray-700">{comp.name}</span>
                        <span className="text-sm font-bold" style={{ color: color.text }}>{comp.weight}%</span>
                      </div>
                      <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${comp.weight}%`, backgroundColor: color.bg }}
                        />
                      </div>
                      {comp.pointsMax != null ? (
                        <p className="text-xs text-gray-400 mt-0.5">
                          Up to {comp.pointsMax} of {comp.pointsAvailable} pts counted
                        </p>
                      ) : comp.dropLowest && (
                        <p className="text-xs text-gray-400 mt-0.5">
                          {(comp.unknownTotal || !comp.countedCount)
                            ? `Lowest ${comp.totalCount} dropped`
                            : `Best ${comp.countedCount} of ${comp.totalCount} counted`
                          }
                        </p>
                      )}
                      {comp.mandatoryMinimum !== null && comp.mandatoryMinimum !== undefined && (
                        <p className="text-xs text-amber-600 mt-0.5">
                          ⚠ Must score ≥{comp.mandatoryMinimum}%
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Letter grade scale */}
            {(course.letterGradeScale || []).length > 0 && (
              <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
                <h2 className="font-semibold text-gray-900 mb-4">Letter Grade Scale</h2>
                <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-2">
                  {course.letterGradeScale.map((g, i) => (
                    <div
                      key={i}
                      className="rounded-xl p-3 text-center"
                      style={{ backgroundColor: color.light, borderColor: color.border, border: '1px solid' }}
                    >
                      <p className="font-bold text-sm" style={{ color: color.text }}>{g.letter}</p>
                      <p className="text-xs text-gray-500 mt-0.5">{g.min}–{g.max}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Late penalty — always shown */}
            <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
              <h2 className="font-semibold text-gray-900 mb-2">Late Penalties</h2>
              {course.latePenaltyPolicy
                ? <p className="text-sm text-gray-700 leading-relaxed">{course.latePenaltyPolicy}</p>
                : <p className="text-sm text-gray-400">None specified in outline.</p>
              }
            </div>

            {/* Scheduled events */}
            <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
              <h2 className="font-semibold text-gray-900 mb-4">
                Scheduled Dates
                <span className="ml-2 text-sm font-normal text-gray-400">({sortedEvents.length} found in outline)</span>
              </h2>
              {sortedEvents.length === 0 ? (
                <p className="text-sm text-gray-400">No dated events found in this outline.</p>
              ) : (
                <div>
                  {sortedEvents.map((ev, i) => (
                    <EventRow
                      key={i}
                      event={ev}
                      onDeleteRequest={handleDeleteRequest}
                      confirmDeleteName={confirmDeleteName}
                      onDeleteConfirm={handleDeleteConfirm}
                      onDeleteCancel={handleDeleteCancel}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Unscheduled / pending items for this course */}
            <UnscheduledSection
              courses={[course]}
              onSelectSection={course.sections?.length > 1
                ? () => setShowSectionPicker(true)
                : undefined}
              onSetAnchor={semester?.firstDayOfClasses ? handleSetAnchor : undefined}
              onProvideDate={handleProvideDate}
              onEnterDates={handleEnterDates}
            />
          </div>
        )}

        {tab === 'calculator' && (
          <GradeCalculator course={course} />
        )}

        {tab === 'calendar' && (
          <Calendar courses={[course]} semester={semester || courseSemester} />
        )}
      </div>

      {showSectionPicker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-6 border-b border-gray-100">
              <h2 className="text-lg font-bold text-gray-900">Update Section</h2>
              <button
                onClick={() => setShowSectionPicker(false)}
                className="text-gray-400 hover:text-gray-600 text-xl leading-none"
              >
                ✕
              </button>
            </div>
            <SectionPicker
              courses={[course]}
              onConfirm={([updated]) => {
                onUpdateCourse?.(updated)
                setShowSectionPicker(false)
              }}
              onBack={() => setShowSectionPicker(false)}
            />
          </div>
        </div>
      )}
    </div>
  )
}
