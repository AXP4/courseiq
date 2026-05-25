import { useState } from 'react'
import Calendar from './Calendar'
import GradeCalculator from './GradeCalculator'

function InfoRow({ label, value }) {
  if (!value) return null
  return (
    <div className="flex flex-col sm:flex-row sm:gap-4">
      <span className="text-xs font-medium text-gray-400 sm:w-28 flex-shrink-0 mt-0.5">{label}</span>
      <span className="text-sm text-gray-800">{value}</span>
    </div>
  )
}

export default function FocusedCourseView({ course, onBack }) {
  const [tab, setTab] = useState('info') // info | calculator | calendar
  const { color } = course

  const TABS = [
    { id: 'info', label: 'Info & Grades' },
    { id: 'calculator', label: 'Grade Calculator' },
    { id: 'calendar', label: 'Course Calendar' },
  ]

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header with course color */}
      <div style={{ backgroundColor: color.bg }} className="text-white">
        <div className="max-w-4xl mx-auto px-6 pt-6 pb-0">
          <button
            onClick={onBack}
            className="text-white/70 hover:text-white text-sm mb-4 flex items-center gap-1"
          >
            ← Back to dashboard
          </button>
          <div className="mb-4">
            <p className="text-white/70 text-sm font-medium">{course.courseCode}</p>
            <h1 className="text-2xl font-bold">{course.courseName}</h1>
            <p className="text-white/70 text-sm mt-1">
              {course.semester} {course.year} · {course.instructor?.name || 'Unknown instructor'}
            </p>
          </div>

          {/* Tab bar */}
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
            {/* Passing requirements warning */}
            {(course.passingRequirements || []).length > 0 && (
              <div className="bg-amber-50 border border-amber-300 rounded-2xl p-5 flex gap-3">
                <span className="text-amber-500 text-xl flex-shrink-0">⚠</span>
                <div>
                  <p className="font-semibold text-amber-800 mb-1">Passing Requirements</p>
                  <ul className="space-y-1">
                    {course.passingRequirements.map((req, i) => (
                      <li key={i} className="text-sm text-amber-700">{req}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {/* Two-column layout */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Instructor & TAs */}
              <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
                <h2 className="font-semibold text-gray-900 mb-4">Instructor</h2>
                <div className="space-y-2">
                  <InfoRow label="Name" value={course.instructor?.name} />
                  <InfoRow label="Email" value={course.instructor?.email} />
                  <InfoRow label="Office" value={course.instructor?.office} />
                  <InfoRow label="Office Hours" value={course.instructor?.officeHours} />
                </div>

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
                            {ta.email && (
                              <p className="text-xs text-gray-500">{ta.email}</p>
                            )}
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
                      {comp.dropLowest && (
                        <p className="text-xs text-gray-400 mt-0.5">
                          Best {comp.countedCount} of {comp.totalCount} counted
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
          </div>
        )}

        {tab === 'calculator' && (
          <GradeCalculator course={course} />
        )}

        {tab === 'calendar' && (
          <Calendar courses={[course]} />
        )}
      </div>
    </div>
  )
}
