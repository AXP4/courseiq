import { useState } from 'react'
import type { Course, CourseChanges, SavedCourse, Semester } from '../types.ts'
import { itemCount, KIND_NAMES } from '../utils/course.ts'
import { changeChild, readDates, scheduleOf, withDates, type DateForm, type Ref, type Undated } from '../utils/schedule.ts'
import DateFields from './DateFields.tsx'
import Modal from './Modal.tsx'
import SectionPicker from './SectionPicker.tsx'

/** One item can stand for many ("10 weekly assignments"), so let the student enter the first date and repeat it */
export const canRepeat = (data: Course, { component }: Ref) => {
  const c = data.grading_components[component]
  return c.children.length === 1 && itemCount(c) !== 1
}

type Props = { courses: SavedCourse[]; semester: Semester; onChangeCourse: (id: string, changes: CourseChanges) => void }

export default function UndatedItems({ courses, semester, onChangeCourse }: Props) {
  const [editing, setEditing] = useState<{ key: string; form: DateForm } | null>(null)
  const [picking, setPicking] = useState<SavedCourse | null>(null)

  const items = courses.flatMap(course => scheduleOf(course, semester).undated
    .map(item => ({ course, item, key: `${course.id}/${item.ref.component}/${item.ref.child}` })))
  if (!items.length) return null

  const save = (course: SavedCourse, item: Undated, form: DateForm) => {
    onChangeCourse(course.id, { data: changeChild(course.data, item.ref, child => withDates(child, form)) })
    setEditing(null)
  }
  const link = 'text-xs underline font-medium flex-shrink-0 text-blue-600 hover:text-blue-800'

  return (
    <section aria-label="No date yet" className="bg-gray-50 border border-gray-200 rounded-xl p-5">
      <h3 className="font-semibold text-gray-700 text-sm mb-1">
        No date yet <span className="ml-1 text-xs font-normal text-gray-400 bg-gray-200 rounded-full px-2 py-0.5">{items.length}</span>
      </h3>
      <p className="text-xs text-gray-500 mb-3">Your outline doesn't give an exact date for these. Check D2L, then fill them in here.</p>
      <div className="space-y-2">
        {items.map(({ course, item, key }) => {
          const open = editing?.key === key ? editing : null
          const isFinal = item.kind === 'exam' && /final/i.test(item.name)
          const hint = isFinal ? "The Registrar's Office posts this date. Check the UofC exam schedule." : item.hint
          return (
            <div key={key} className="bg-white rounded-lg px-3 py-2.5 border border-gray-200">
              <div className="flex items-center gap-3">
                <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: course.color.bg }} />
                <span className="text-xs font-semibold text-gray-500 flex-shrink-0">{course.data.course_code}</span>
                <span className="text-sm text-gray-800 flex-1 min-w-0 truncate">{item.name}</span>
                <span className="text-xs text-gray-400 flex-shrink-0 hidden sm:inline">{KIND_NAMES[item.kind]}</span>
                {item.reason === 'section'
                  ? <button onClick={() => setPicking(course)} className={link}>Pick your section</button>
                  : (
                    <button onClick={() => setEditing(open ? null : { key, form: readDates(course, item.ref, semester) })} className={link}>
                      {open ? 'Cancel' : item.reason === 'due' ? 'Enter due date' : 'Enter dates'}
                    </button>
                  )}
              </div>
              {hint && <p className="text-xs text-gray-400 mt-1 ml-5">{hint}</p>}
              {open && (
                <div className="mt-2.5 ml-5 flex flex-wrap items-end gap-4">
                  <DateFields value={open.form} kind={item.kind} canRepeat={canRepeat(course.data, item.ref)} onChange={form => setEditing({ key, form })} />
                  <button onClick={() => save(course, item, open.form)} disabled={item.reason === 'due' ? !open.form.close : !open.form.open && !open.form.close}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:bg-gray-200 disabled:text-gray-400">Save</button>
                </div>
              )}
            </div>
          )
        })}
      </div>
      {picking && (
        <Modal title="Select Your Section" onClose={() => setPicking(null)}>
          <SectionPicker courses={[picking]} onBack={() => setPicking(null)}
            onConfirm={([selectedSections]) => { onChangeCourse(picking.id, { selectedSections }); setPicking(null) }} />
        </Modal>
      )}
    </section>
  )
}
