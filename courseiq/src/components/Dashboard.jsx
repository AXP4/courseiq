import { useState } from 'react'
import CourseCard from './CourseCard'
import Calendar from './Calendar'
import CourseUpload from './CourseUpload'
import SemesterSelector from './SemesterSelector'

export default function Dashboard({
  semester,
  setSemester,
  semesterSchedules,
  courses,
  setCourses,
  apiKey,
  onOpenSettings,
  onOpenCourse,
  onParsedCourses,
}) {
  const [showUpload, setShowUpload] = useState(false)
  // hiddenIds: courses toggled OFF in the calendar filter
  const [hiddenIds, setHiddenIds] = useState(new Set())

  const toggleFilter = (id) => {
    setHiddenIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const visibleCourses = courses.filter(c => !hiddenIds.has(c.id))

  const handleDelete = (id) => {
    setCourses(prev => prev.filter(c => c.id !== id))
    setHiddenIds(prev => {
      const next = new Set(prev)
      next.delete(id)
      return next
    })
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between sticky top-0 z-10 shadow-sm">
        <div className="flex items-center gap-3">
          <img src="/icon-192.png" alt="CourseIQ" className="w-8 h-8 rounded-lg" />
          <h1 className="text-xl font-bold text-gray-900">CourseIQ</h1>
        </div>
        <div className="flex items-center gap-3">
          {semester && (
            <span className="text-xs font-semibold text-gray-600 bg-gray-100 px-3 py-1.5 rounded-full">
              {semester.season} {semester.year}
            </span>
          )}
          {semester && (
            <button
              onClick={() => setSemester(null)}
              className="text-xs text-gray-400 hover:text-gray-600"
              title="Change semester"
            >
              Change
            </button>
          )}
          <button
            onClick={onOpenSettings}
            className="p-2 text-gray-500 hover:text-gray-700 rounded-lg hover:bg-gray-100 transition-colors"
            title="Settings"
          >
            ⚙
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        {!semester ? (
          <SemesterSelector onSelect={setSemester} savedSchedules={semesterSchedules} />
        ) : (
          <>
            {/* Courses section */}
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold text-gray-700">
                Courses
                {courses.length > 0 && (
                  <span className="ml-2 text-gray-400 font-normal text-sm">({courses.length})</span>
                )}
              </h2>
              <button
                onClick={() => setShowUpload(true)}
                className="bg-blue-600 text-white px-4 py-2 rounded-xl text-sm font-semibold hover:bg-blue-700 transition-colors flex items-center gap-1.5"
              >
                <span>+</span>
                <span>Upload Outline</span>
              </button>
            </div>

            {courses.length === 0 ? (
              <div
                onClick={() => setShowUpload(true)}
                className="border-2 border-dashed border-gray-200 rounded-2xl p-12 text-center cursor-pointer hover:border-blue-300 hover:bg-blue-50/30 transition-all mb-8"
              >
                <div className="text-4xl mb-3">📄</div>
                <p className="font-semibold text-gray-600">No courses yet</p>
                <p className="text-sm text-gray-400 mt-1">Upload your course outline PDFs to get started</p>
                <button className="mt-4 bg-blue-600 text-white px-5 py-2 rounded-xl text-sm font-semibold hover:bg-blue-700">
                  Upload Outline
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 mb-8">
                {courses.map(course => (
                  <CourseCard
                    key={course.id}
                    course={course}
                    onClick={() => onOpenCourse(course.id)}
                    onDelete={() => handleDelete(course.id)}
                  />
                ))}
              </div>
            )}

            {/* Calendar section */}
            {courses.length > 0 && (
              <>
                {/* Filter chips */}
                <div className="flex flex-wrap gap-2 mb-4 items-center">
                  <span className="text-xs font-medium text-gray-400">Filter:</span>
                  {courses.map(course => {
                    const isHidden = hiddenIds.has(course.id)
                    return (
                      <button
                        key={course.id}
                        onClick={() => toggleFilter(course.id)}
                        className={`px-3 py-1 rounded-full text-xs font-semibold border-2 transition-all ${
                          isHidden ? 'opacity-40' : 'opacity-100'
                        }`}
                        style={{
                          backgroundColor: isHidden ? 'transparent' : course.color.light,
                          color: course.color.text,
                          borderColor: course.color.bg,
                        }}
                        title={isHidden ? 'Show on calendar' : 'Hide from calendar'}
                      >
                        {course.courseCode}
                      </button>
                    )
                  })}
                </div>

                <Calendar courses={visibleCourses} semester={semester} />
              </>
            )}
          </>
        )}
      </main>

      {showUpload && (
        <CourseUpload
          apiKey={apiKey}
          semester={semester}
          onParsed={(parsed) => {
            setShowUpload(false)
            onParsedCourses(parsed)
          }}
          onClose={() => setShowUpload(false)}
        />
      )}
    </div>
  )
}
