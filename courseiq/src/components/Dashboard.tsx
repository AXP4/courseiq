import { useState } from 'react'
import type { CourseChanges, Draft, SavedCourse, Semester } from '../types.ts'
import { labelOf } from '../utils/semesters.ts'
import Calendar from './Calendar.tsx'
import CourseCard from './CourseCard.tsx'
import CourseUpload from './CourseUpload.tsx'

type Props = {
  isAdmin: boolean
  semesters: Semester[] | null // null = still loading
  semester: Semester | null
  courses: SavedCourse[] | null
  onChooseSemester: (id: string) => void
  onOpenSemesters: () => void
  onOpenSettings: () => void
  onOpenCourse: (id: string) => void
  onDeleteCourse: (id: string) => void
  onChangeCourse: (id: string, changes: CourseChanges) => void
  onParsed: (drafts: Draft[]) => void
}

const primary = 'bg-blue-600 text-white px-4 py-2 rounded-xl text-sm font-semibold hover:bg-blue-700 transition-colors'

export default function Dashboard(props: Props) {
  const { isAdmin, semesters, semester, courses } = props
  const [showUpload, setShowUpload] = useState(false)
  const [hidden, setHidden] = useState<Set<string>>(new Set()) // courses switched off in the calendar

  const toggle = (id: string) => setHidden(prev => {
    const next = new Set(prev)
    if (!next.delete(id)) next.add(id)
    return next
  })

  function content() {
    if (!semesters || (semester && !courses)) return <p className="text-center text-gray-400 text-sm py-16">Loading…</p>
    if (!semester || !courses) {
      return (
        <div className="text-center py-16">
          <p className="font-semibold text-gray-700">No semesters yet</p>
          <p className="text-sm text-gray-500 mt-1 mb-4">{isAdmin ? 'Add the dates of the first semester to get started.' : 'The admin adds the semester dates. Please check back soon.'}</p>
          {isAdmin && <button onClick={props.onOpenSemesters} className={primary}>Add a semester</button>}
        </div>
      )
    }
    return (
      <>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold text-gray-700">
            Courses{courses.length > 0 && <span className="ml-2 text-gray-400 font-normal text-sm">({courses.length})</span>}
          </h2>
          <button onClick={() => setShowUpload(true)} className={primary}>+ Upload Outline</button>
        </div>

        {courses.length === 0 ? (
          <button onClick={() => setShowUpload(true)}
            className="block w-full border-2 border-dashed border-gray-200 rounded-2xl p-12 text-center hover:border-blue-300 hover:bg-blue-50/30 transition-all mb-8">
            <span className="block text-4xl mb-3">📄</span>
            <span className="block font-semibold text-gray-600">No courses yet</span>
            <span className="block text-sm text-gray-400 mt-1">Upload your {labelOf(semester)} course outline PDFs to get started</span>
          </button>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 mb-8">
              {courses.map(c => <CourseCard key={c.id} course={c} onOpen={() => props.onOpenCourse(c.id)} onDelete={() => props.onDeleteCourse(c.id)} />)}
            </div>
            <div className="flex flex-wrap gap-2 mb-4 items-center">
              <span className="text-xs font-medium text-gray-400">Filter:</span>
              {courses.map(c => {
                const off = hidden.has(c.id)
                return (
                  <button key={c.id} onClick={() => toggle(c.id)} aria-pressed={!off}
                    className={`px-3 py-1 rounded-full text-xs font-semibold border-2 transition-all ${off ? 'opacity-40' : ''}`}
                    style={{ backgroundColor: off ? 'transparent' : c.color.light, color: c.color.text, borderColor: c.color.bg }}>
                    {c.data.course_code}
                  </button>
                )
              })}
            </div>
            <Calendar key={semester.id} courses={courses.filter(c => !hidden.has(c.id))} semester={semester} onChangeCourse={props.onChangeCourse} />
          </>
        )}
      </>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200 px-4 sm:px-6 py-4 flex items-center justify-between sticky top-0 z-10 shadow-sm">
        <div className="flex items-center gap-3">
          <img src="/icon-192.png" alt="" className="w-8 h-8 rounded-lg" />
          <h1 className="text-xl font-bold text-gray-900">CourseIQ</h1>
        </div>
        <div className="flex items-center gap-3">
          {semester && semesters && (
            <select aria-label="Semester" value={semester.id} onChange={e => props.onChooseSemester(e.target.value)}
              className="text-xs font-semibold text-gray-600 bg-gray-100 px-3 py-1.5 rounded-full border-0 focus:outline-none focus:ring-2 focus:ring-blue-500">
              {semesters.map(s => <option key={s.id} value={s.id}>{labelOf(s)}</option>)}
            </select>
          )}
          <button onClick={props.onOpenSettings} aria-label="Settings" title="Settings" className="p-2 text-gray-500 hover:text-gray-700 rounded-lg hover:bg-gray-100 transition-colors">⚙</button>
        </div>
      </header>
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8">{content()}</main>
      {showUpload && semester && <CourseUpload semester={semester} onParsed={props.onParsed} onClose={() => setShowUpload(false)} />}
    </div>
  )
}
