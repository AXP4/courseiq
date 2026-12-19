import { useState, type ReactNode } from 'react'
import type { CourseChanges, Person, SavedCourse, Scores, Semester } from '../types.ts'
import { countingText, KIND_NAMES, lecturersOf, minimumPercent, ruleText, SECTION_NAMES, SECTION_TYPES, sectionOf, typesToChoose, type Kind } from '../utils/course.ts'
import { longDate } from '../utils/dates.ts'
import { removeEvent, scheduleOf, type CalendarEvent } from '../utils/schedule.ts'
import Calendar, { timeRange } from './Calendar.tsx'
import GradeCalculator from './GradeCalculator.tsx'
import Modal from './Modal.tsx'
import SectionPicker from './SectionPicker.tsx'
import UndatedItems from './UndatedItems.tsx'

const KIND_COLORS: Record<Kind, { backgroundColor: string; color: string }> = {
  exam: { backgroundColor: '#FEE2E2', color: '#991B1B' },
  assignment: { backgroundColor: '#DBEAFE', color: '#1E40AF' },
  quiz: { backgroundColor: '#FEF9C3', color: '#854D0E' },
  lab: { backgroundColor: '#D1FAE5', color: '#065F46' },
  other: { backgroundColor: '#F3F4F6', color: '#374151' },
}

function Box({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <section className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
      <h2 className="font-semibold text-gray-900 mb-4">{title}</h2>
      {children}
    </section>
  )
}
function InfoRow({ label, value }: { label: string; value: string | null }) {
  return value && (
    <div className="flex flex-col sm:flex-row sm:gap-4">
      <span className="text-xs font-medium text-gray-400 sm:w-28 flex-shrink-0 mt-0.5">{label}</span>
      <span className="text-sm text-gray-800 min-w-0 break-words">{value}</span>
    </div>
  )
}
const Contact = ({ person }: { person: Person }) => (
  <div className="space-y-2 py-4 first:pt-0 last:pb-0">
    <InfoRow label="Instructor" value={person.name} />
    <InfoRow label="Email" value={person.email} />
    <InfoRow label="Office" value={person.office} />
    <InfoRow label="Office hours" value={person.office_hours} />
  </div>
)
const Policy = ({ title, text }: { title: string; text: string | null }) => (
  <Box title={title}><p className={`text-sm leading-relaxed whitespace-pre-line ${text ? 'text-gray-700' : 'text-gray-400'}`}>{text ?? 'None specified in outline.'}</p></Box>
)

function EventRow({ event: e, onRemove }: { event: CalendarEvent; onRemove: () => void }) {
  const [confirming, setConfirming] = useState(false)
  return (
    <div className="py-2.5 border-b border-gray-50 last:border-0">
      <div className="flex items-center gap-3">
        <div className="w-36 flex-shrink-0">
          <p className="text-xs font-semibold text-gray-700">{longDate(e.date)}</p>
          {e.time && <p className="text-xs text-gray-400 mt-0.5">{timeRange(e)}</p>}
        </div>
        <p className="flex-1 min-w-0 text-sm text-gray-800 truncate">{e.title}</p>
        <div className="flex items-center gap-1.5 flex-shrink-0">
          {e.choice && <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-purple-100 text-purple-700">Choose one</span>}
          {e.label && <span className="text-xs text-gray-400 font-medium">{e.label}</span>}
          {e.estimated && <span className="text-xs text-indigo-400 font-medium" title="We worked this date out from the outline. Check D2L.">~est.</span>}
          <span className="text-xs font-semibold px-2 py-0.5 rounded-full hidden sm:inline" style={KIND_COLORS[e.kind]}>{KIND_NAMES[e.kind]}</span>
          {confirming ? (
            <span className="flex items-center gap-1 ml-1 text-xs">
              <span className="text-gray-400">{e.monday ? 'Skip this week?' : 'Remove?'}</span>
              <button onClick={() => { setConfirming(false); onRemove() }} className="font-semibold text-red-500 hover:text-red-700 px-1">Yes</button>
              <button onClick={() => setConfirming(false)} className="text-gray-400 hover:text-gray-600 px-1">No</button>
            </span>
          ) : (
            <button onClick={() => setConfirming(true)} aria-label={`Remove ${e.title}`} className="ml-1 text-gray-300 hover:text-red-400 text-base font-bold leading-none">×</button>
          )}
        </div>
      </div>
      {e.notes.map((n, i) => <p key={i} className="mt-1 ml-[9.75rem] text-xs text-amber-600">⚠ {n}</p>)}
    </div>
  )
}

const TABS = [['info', 'Info & Grades'], ['calculator', 'Grade Calculator'], ['calendar', 'Course Calendar']] as const
type Props = { course: SavedCourse; semester: Semester; onBack: () => void; onChange: (changes: CourseChanges) => void; onSaveScores: (scores: Scores) => Promise<unknown> }

export default function FocusedCourseView({ course, semester, onBack, onChange, onSaveScores }: Props) {
  const [tab, setTab] = useState<typeof TABS[number][0]>('info')
  const [picking, setPicking] = useState(false)
  const { color, data } = course
  const lecturers = lecturersOf(course)
  const { events } = scheduleOf(course, semester)
  const classes = SECTION_TYPES.filter(t => data.sections[t].length > 0)
  const change = (_id: string, changes: CourseChanges) => onChange(changes)

  const info = () => (
    <div className="space-y-6">
      <section className="bg-amber-50 border border-amber-300 rounded-2xl p-5 flex gap-3">
        <span className="text-amber-500 text-xl flex-shrink-0">⚠</span>
        <div>
          <h2 className="font-semibold text-amber-800 mb-1">Passing Requirements</h2>
          {data.pass_conditions.length
            ? data.pass_conditions.map((p, i) => <p key={i} className="text-sm text-amber-700">{ruleText(p)}</p>)
            : <p className="text-sm text-amber-700">None specified in outline.</p>}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Box title="People & Classes">
          <div className="divide-y divide-gray-100">{lecturers.map((p, i) => <Contact key={i} person={p} />)}</div>
          {classes.length > 0 && (
            <div className="mt-5 pt-5 border-t border-gray-100 space-y-2">
              <div className="flex justify-between">
                <h3 className="font-semibold text-gray-700 text-sm">Your classes</h3>
                {typesToChoose(data).length > 0 && <button onClick={() => setPicking(true)} className="text-xs font-semibold text-blue-600 hover:text-blue-800">Change section</button>}
              </div>
              {classes.map(t => {
                const s = sectionOf(course, t)
                const text = s && [s.section_id, s.meeting_days.map(d => d.slice(0, 3)).join('/'), s.meeting_time, s.location].filter(Boolean).join(' · ')
                return <InfoRow key={t} label={SECTION_NAMES[t]} value={text ?? 'Not chosen yet'} />
              })}
            </div>
          )}
          {data.teaching_assistants.length > 0 && (
            <div className="mt-5 pt-5 border-t border-gray-100 space-y-2">
              <h3 className="font-semibold text-gray-700 text-sm">Teaching Assistants</h3>
              {data.teaching_assistants.map((ta, i) => <InfoRow key={i} label={ta.name} value={ta.email ?? 'No email given'} />)}
            </div>
          )}
        </Box>

        <Box title="Grade Breakdown">
          <div className="space-y-3">
            {data.grading_components.map((c, i) => {
              const minimum = minimumPercent(data, c)
              return (
                <div key={i}>
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-sm text-gray-700">{c.name}</span>
                    <span className="text-sm font-bold" style={{ color: color.text }}>{c.weight_percent ?? '?'}%</span>
                  </div>
                  <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                    <div className="h-full rounded-full" style={{ width: `${Math.min(100, c.weight_percent ?? 0)}%`, backgroundColor: color.bg }} />
                  </div>
                  {countingText(c) && <p className="text-xs text-gray-400 mt-0.5">{countingText(c)}</p>}
                  {minimum !== null && <p className="text-xs text-amber-600 mt-0.5">⚠ Must score at least {minimum}%</p>}
                </div>
              )
            })}
          </div>
        </Box>
      </div>

      {data.grade_scale.length > 0 && (
        <Box title="Letter Grade Scale">
          <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-2">
            {data.grade_scale.map((g, i) => (
              <div key={i} className="rounded-xl p-3 text-center" style={{ backgroundColor: color.light, border: `1px solid ${color.border}` }}>
                <p className="font-bold text-sm" style={{ color: color.text }}>{g.letter}</p>
                <p className="text-xs text-gray-500 mt-0.5">{g.min === null ? '?' : `${g.min}+`}</p>
              </div>
            ))}
          </div>
        </Box>
      )}

      <Policy title="Late Policy" text={data.late_policy} />
      <Policy title="AI Policy" text={data.ai_policy} />

      <Box title={<>Dates <span className="ml-1 text-sm font-normal text-gray-400">({events.length})</span></>}>
        {events.length
          ? events.map((e, i) => <EventRow key={`${i}/${e.title}/${e.date}`} event={e} onRemove={() => onChange({ data: removeEvent(data, e) })} />)
          : <p className="text-sm text-gray-400">No dates found in this outline.</p>}
      </Box>
      <UndatedItems courses={[course]} semester={semester} onChangeCourse={change} />
    </div>
  )

  return (
    <div className="min-h-screen bg-gray-50">
      <div style={{ backgroundColor: color.bg }} className="text-white">
        <div className="max-w-4xl mx-auto px-6 pt-6">
          <button onClick={onBack} className="text-white/70 hover:text-white text-sm mb-4">← Back to dashboard</button>
          <p className="text-white/70 text-sm font-medium">{data.course_code}</p>
          <h1 className="text-2xl font-bold">{data.course_name}</h1>
          <p className="text-white/70 text-sm mt-1 mb-4">{data.semester} · {lecturers.map(p => p.name).join(', ') || 'Unknown instructor'}</p>
          <div className="flex gap-1 -mb-px overflow-x-auto">
            {TABS.map(([id, label]) => (
              <button key={id} onClick={() => setTab(id)}
                className={`px-4 py-2 rounded-t-lg text-sm font-medium whitespace-nowrap transition-colors ${tab === id ? 'bg-gray-50 text-gray-900' : 'text-white/70 hover:text-white hover:bg-white/10'}`}>
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <main className="max-w-4xl mx-auto px-6 py-8">
        {tab === 'info' && info()}
        {tab === 'calculator' && <GradeCalculator course={course} onSave={onSaveScores} />}
        {tab === 'calendar' && <Calendar courses={[course]} semester={semester} onChangeCourse={change} />}
      </main>

      {picking && (
        <Modal title="Select Your Section" onClose={() => setPicking(false)}>
          <SectionPicker courses={[course]} onBack={() => setPicking(false)}
            onConfirm={([selectedSections]) => { onChange({ selectedSections }); setPicking(false) }} />
        </Modal>
      )}
    </div>
  )
}
