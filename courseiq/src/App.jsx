import { useState, useEffect } from 'react'
import useLocalStorage from './hooks/useLocalStorage'
import { COURSE_COLORS } from './constants/colors'
import { resolveAssessmentDates, validateExplicitDateDays, normalizeCourseSchedule } from './utils/calendarUtils'
import { isDevMode } from './utils/gemini'
import ApiKeySetup from './components/ApiKeySetup'
import Dashboard from './components/Dashboard'
import FocusedCourseView from './components/FocusedCourseView'
import Settings from './components/Settings'
import ConfirmationScreen from './components/ConfirmationScreen'

export default function App() {
  const [apiKey, setApiKey] = useLocalStorage('courseiq_api_key', '')
  const [semester, setSemester] = useLocalStorage('courseiq_semester', null)
  const [courses, setCourses] = useLocalStorage('courseiq_courses', [])
  const [semesterSchedules, setSemesterSchedules] = useLocalStorage('courseiq_semester_schedules', {})

  const [view, setView] = useState('dashboard') // dashboard | course | settings | confirm
  const [selectedCourseId, setSelectedCourseId] = useState(null)
  const [pendingCourses, setPendingCourses] = useState([])

  // When confirming a semester, save its dates keyed by "season-year" so that
  // switching away and back restores exactly what the student entered.
  const handleSetSemester = (newSemester) => {
    if (newSemester) {
      const key = `${newSemester.season}-${newSemester.year}`
      setSemesterSchedules(prev => ({ ...prev, [key]: newSemester }))
    }
    setSemester(newSemester)
  }

  // Only expose courses that belong to the active semester.
  // The full `courses` array in localStorage is never trimmed, so switching
  // back to a previous semester restores those courses automatically.
  const semesterCourses = semester
    ? courses.filter(c => c.semester === semester.season && Number(c.year) === Number(semester.year))
    : courses

  // Re-resolve pattern assessments whenever any semester date changes.
  // Only touches courses that belong to the active semester so cross-semester
  // courses aren't accidentally re-dated with the wrong start date.
  useEffect(() => {
    if (!semester?.firstDayOfClasses) return
    setCourses(prev => prev.map(c => {
      if (c.semester !== semester.season || Number(c.year) !== Number(semester.year)) return c
      const resolved = resolveAssessmentDates(c, semester.firstDayOfClasses, semester)
      return validateExplicitDateDays(resolved, semester)
    }))
  }, [semester?.firstDayOfClasses, semester?.termBreakStart, semester?.termBreakEnd]) // eslint-disable-line react-hooks/exhaustive-deps

  // Gate: no API key
  if (!apiKey) {
    return <ApiKeySetup onSave={setApiKey} />
  }

  // Confirmation screen after parsing
  if (view === 'confirm' && pendingCourses.length > 0) {
    return (
      <ConfirmationScreen
        pendingCourses={pendingCourses}
        onConfirm={(confirmed) => {
          // Pick colors that aren't already used by existing courses
          const usedBgs = new Set(courses.map(c => c.color?.bg))
          let colorCursor = 0
          const withIds = confirmed.map((c) => {
            while (colorCursor < COURSE_COLORS.length && usedBgs.has(COURSE_COLORS[colorCursor].bg)) {
              colorCursor++
            }
            const color = COURSE_COLORS[colorCursor % COURSE_COLORS.length]
            usedBgs.add(color.bg)
            colorCursor++
            const base = normalizeCourseSchedule({ ...c, id: crypto.randomUUID(), color })
            const dated = semester?.firstDayOfClasses
              ? resolveAssessmentDates(base, semester.firstDayOfClasses, semester)
              : base
            return validateExplicitDateDays(dated, semester)
          })
          setCourses(prev => [...prev, ...withIds])
          setPendingCourses([])
          setView('dashboard')
        }}
        onCancel={() => {
          setPendingCourses([])
          setView('dashboard')
        }}
      />
    )
  }

  // Settings
  if (view === 'settings') {
    return (
      <Settings
        apiKey={apiKey}
        onUpdateKey={(k) => setApiKey(k)}
        onDeleteKey={() => {
          setApiKey('')
        }}
        onClearAll={() => {
          setCourses([])
          setSemester(null)
          setSemesterSchedules({})
          setApiKey('')
          setView('dashboard')
        }}
        onBack={() => setView('dashboard')}
      />
    )
  }

  // Focused course view
  if (view === 'course' && selectedCourseId) {
    const course = courses.find(c => c.id === selectedCourseId)
    if (course) {
      return (
        <FocusedCourseView
          course={course}
          semester={semester}
          onBack={() => {
            setView('dashboard')
            setSelectedCourseId(null)
          }}
          onUpdateCourse={(updated) => {
            const resolved = semester?.firstDayOfClasses
              ? resolveAssessmentDates(updated, semester.firstDayOfClasses, semester)
              : updated
            const validated = validateExplicitDateDays(resolved, semester)
            setCourses(prev => prev.map(c => c.id === validated.id ? validated : c))
          }}
        />
      )
    }
  }

  // Main dashboard
  return (
    <>
    {isDevMode() && (
      <div className="fixed bottom-4 right-4 z-50 bg-orange-500 text-white text-xs font-bold px-3 py-1.5 rounded-full shadow-lg select-none pointer-events-none">
        DEV
      </div>
    )}
    <Dashboard
      semester={semester}
      setSemester={handleSetSemester}
      semesterSchedules={semesterSchedules}
      courses={semesterCourses}
      setCourses={setCourses}
      apiKey={apiKey}
      onOpenSettings={() => setView('settings')}
      onOpenCourse={(id) => {
        setSelectedCourseId(id)
        setView('course')
      }}
      onParsedCourses={(parsed) => {
        setPendingCourses(parsed)
        setView('confirm')
      }}
    />
    </>
  )
}
