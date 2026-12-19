import { useCallback, useEffect, useRef, useState } from 'react'
import ConfirmationScreen from './components/ConfirmationScreen.tsx'
import type { Auth } from './components/AuthGate.tsx'
import Dashboard from './components/Dashboard.tsx'
import FocusedCourseView from './components/FocusedCourseView.tsx'
import SemesterAdmin from './components/SemesterAdmin.tsx'
import Settings from './components/Settings.tsx'
import { nextColor } from './constants/colors.ts'
import type { CourseChanges, Draft, SavedCourse, Semester } from './types.ts'
import { api, messageOf } from './utils/api.ts'
import { isDevMode } from './utils/devMode.ts'
import { currentSemester } from './utils/semesters.ts'

type View = { name: 'dashboard' | 'settings' | 'semesters' } | { name: 'course'; id: string } | { name: 'confirm'; drafts: Draft[] }
const CHOSEN = 'courseiq_semester_id' // which semester this browser last looked at

export default function App({ user, onLogout }: Auth) {
  const [semesters, setSemesters] = useState<Semester[] | null>(null)
  const [semesterId, setSemesterId] = useState(() => localStorage.getItem(CHOSEN))
  const [courses, setCourses] = useState<SavedCourse[] | null>(null)
  const [view, setView] = useState<View>({ name: 'dashboard' })
  const [error, setError] = useState('')

  const semester = semesters?.find(s => s.id === semesterId) ?? (semesters && currentSemester(semesters))
  const activeId = semester?.id
  const home = () => setView({ name: 'dashboard' })

  const loadSemesters = useCallback(() => api.semesters().then(setSemesters, e => setError(messageOf(e))), [])
  useEffect(() => { loadSemesters() }, [loadSemesters])

  const latestLoad = useRef(0)
  const loadCourses = useCallback(async () => {
    if (!activeId) return
    const load = ++latestLoad.current // a slow answer for the previous semester must not replace this one
    try {
      const loaded = await api.courses(activeId)
      if (load === latestLoad.current) setCourses(loaded)
    } catch (e) {
      if (load === latestLoad.current) setError(messageOf(e))
    }
  }, [activeId])
  useEffect(() => { setCourses(null); loadCourses() }, [loadCourses])

  const chooseSemester = (id: string) => {
    localStorage.setItem(CHOSEN, id)
    setSemesterId(id)
  }

  // Shown at once, then saved. Saves go out one by one, so an older one can never overwrite a newer one.
  const saves = useRef<Promise<unknown>>(Promise.resolve())
  const saveCourse = (id: string, changes: CourseChanges): Promise<unknown> => {
    setCourses(list => list && list.map(c => c.id === id ? { ...c, ...changes } : c))
    const save = saves.current.then(() => api.changeCourse(id, changes))
    saves.current = save.catch(() => {})
    return save
  }
  // On failure, go back to what the server has
  const onFailure = (e: unknown) => { setError(`That change wasn't saved. ${messageOf(e)}`); loadCourses() }
  const changeCourse = (id: string, changes: CourseChanges) => { saveCourse(id, changes).catch(onFailure) }

  const deleteCourse = (id: string) => {
    setCourses(list => list && list.filter(c => c.id !== id))
    api.deleteCourse(id).catch(onFailure)
  }

  const retry = () => {
    setError('')
    if (semesters) loadCourses()
    else loadSemesters()
  }

  function screen() {
    if (view.name === 'settings') {
      return <Settings user={user} onLogout={onLogout} onBack={home} onOpenSemesters={() => setView({ name: 'semesters' })}
        onDeleteAll={async () => { await api.deleteAllCourses(); setCourses([]) }} />
    }
    if (view.name === 'semesters') {
      return <SemesterAdmin semesters={semesters ?? []} onBack={home}
        onDeleted={id => setSemesters(list => (list ?? []).filter(s => s.id !== id))}
        onSaved={saved => setSemesters(list => [saved, ...(list ?? []).filter(s => s.id !== saved.id)].sort((a, b) => b.firstDayOfClasses.localeCompare(a.firstDayOfClasses)))} />
    }
    if (view.name === 'confirm' && semester) {
      return (
        <ConfirmationScreen drafts={view.drafts} semester={semester} onCancel={home}
          onSave={async (draft, savedNow) => {
            const color = nextColor([...courses ?? [], ...savedNow].map(c => c.color))
            return api.addCourse({ ...draft, semesterId: semester.id, color })
          }}
          onDone={saved => { setCourses(list => [...list ?? [], ...saved]); home() }} />
      )
    }
    if (view.name === 'course' && semester) {
      const course = courses?.find(c => c.id === view.id)
      if (course) return <FocusedCourseView key={course.id} course={course} semester={semester} onBack={home}
        onChange={changes => changeCourse(course.id, changes)} onSaveScores={scores => saveCourse(course.id, { scores })} />
    }
    return <Dashboard isAdmin={user.role === 'admin'} semesters={semesters} semester={semester ?? null} courses={courses}
      onChooseSemester={chooseSemester} onOpenSemesters={() => setView({ name: 'semesters' })} onOpenSettings={() => setView({ name: 'settings' })}
      onOpenCourse={id => setView({ name: 'course', id })} onDeleteCourse={deleteCourse} onChangeCourse={changeCourse}
      onParsed={drafts => setView({ name: 'confirm', drafts })} />
  }

  return (
    <>
      {error && (
        <div role="alert" className="sticky top-0 z-40 bg-red-50 border-b border-red-200 px-6 py-3 flex items-center justify-center gap-4 text-sm text-red-700">
          <span>{error}</span>
          <button onClick={retry} className="font-semibold underline hover:text-red-900">Reload</button>
        </div>
      )}
      {screen()}
      {isDevMode() && (
        <div className="fixed bottom-4 right-4 z-50 bg-orange-500 text-white text-xs font-bold px-3 py-1.5 rounded-full shadow-lg select-none pointer-events-none">DEV</div>
      )}
    </>
  )
}
