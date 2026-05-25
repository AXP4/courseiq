import { useState } from 'react'
import useLocalStorage from './hooks/useLocalStorage'
import { COURSE_COLORS } from './constants/colors'
import ApiKeySetup from './components/ApiKeySetup'
import Dashboard from './components/Dashboard'
import FocusedCourseView from './components/FocusedCourseView'
import Settings from './components/Settings'
import ConfirmationScreen from './components/ConfirmationScreen'

export default function App() {
  const [apiKey, setApiKey] = useLocalStorage('courseiq_api_key', '')
  const [semester, setSemester] = useLocalStorage('courseiq_semester', null)
  const [courses, setCourses] = useLocalStorage('courseiq_courses', [])

  const [view, setView] = useState('dashboard') // dashboard | course | settings | confirm
  const [selectedCourseId, setSelectedCourseId] = useState(null)
  const [pendingCourses, setPendingCourses] = useState([])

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
          const startIdx = courses.length
          const withIds = confirmed.map((c, i) => ({
            ...c,
            id: crypto.randomUUID(),
            color: COURSE_COLORS[(startIdx + i) % COURSE_COLORS.length],
          }))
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
          onBack={() => {
            setView('dashboard')
            setSelectedCourseId(null)
          }}
        />
      )
    }
  }

  // Main dashboard
  return (
    <Dashboard
      semester={semester}
      setSemester={setSemester}
      courses={courses}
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
  )
}
