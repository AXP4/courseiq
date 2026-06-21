import { useState } from 'react'

export default function CourseCard({ course, onClick, onDelete }) {
  const [showPopup, setShowPopup] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const { color } = course

  const handleDelete = (e) => {
    e.stopPropagation()
    if (confirmDelete) {
      onDelete()
    } else {
      setConfirmDelete(true)
    }
  }

  const handleCardClick = () => {
    if (confirmDelete) {
      setConfirmDelete(false)
      return
    }
    onClick()
  }

  return (
    <div
      className="relative bg-white rounded-2xl border border-gray-200 shadow-sm hover:shadow-md transition-all cursor-pointer overflow-hidden"
      onMouseEnter={() => setShowPopup(true)}
      onMouseLeave={() => { setShowPopup(false); setConfirmDelete(false) }}
      onClick={handleCardClick}
    >
      {/* Color strip */}
      <div
        className="h-2 w-full"
        style={{ backgroundColor: color.bg }}
      />

      <div className="p-5">
        <div className="flex items-start justify-between">
          <div className="flex-1 min-w-0">
            <span
              className="inline-block text-xs font-bold px-2 py-0.5 rounded-md mb-2"
              style={{ backgroundColor: color.light, color: color.text }}
            >
              {course.courseCode}
            </span>
            <h3 className="font-semibold text-gray-900 text-sm leading-tight line-clamp-2">
              {course.courseName}
            </h3>
          </div>
          <button
            onClick={handleDelete}
            className={`ml-2 flex-shrink-0 text-xs px-2 py-1 rounded transition-colors ${
              confirmDelete
                ? 'bg-red-100 text-red-700 font-semibold'
                : 'text-gray-400 hover:text-red-500 hover:bg-red-50'
            }`}
          >
            {confirmDelete ? 'Confirm' : '✕'}
          </button>
        </div>

        <p className="text-xs text-gray-500 mt-2">
          {course.selectedSections?.Lecture?.instructor?.name
            || course.sections?.[0]?.instructor?.name
            || course.instructor?.name
            || 'Unknown instructor'}
        </p>
        <p className="text-xs text-gray-400 mt-0.5">
          {course.semester} {course.year}
        </p>
      </div>

      {/* Hover popup */}
      {showPopup && !confirmDelete && (
        <div
          className="absolute left-0 right-0 bottom-full mb-2 z-20 mx-2"
          onClick={e => e.stopPropagation()}
        >
          <div className="bg-white border border-gray-200 rounded-xl shadow-xl p-4">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
              Grade Breakdown
            </p>
            {(course.gradingComponents || []).length === 0 ? (
              <p className="text-xs text-gray-400">No components found.</p>
            ) : (
              <div className="space-y-1">
                {course.gradingComponents.map((comp, i) => (
                  <div key={i} className="flex justify-between items-center">
                    <span className="text-xs text-gray-700 truncate mr-2">{comp.name}</span>
                    <span
                      className="text-xs font-bold flex-shrink-0"
                      style={{ color: color.text }}
                    >
                      {comp.weight}%
                    </span>
                  </div>
                ))}
              </div>
            )}

            {(course.passingRequirements || []).length > 0 && (
              <div className="mt-3 pt-3 border-t border-gray-100">
                <p className="text-xs font-semibold text-amber-700 mb-1">⚠ Passing Requirements</p>
                {course.passingRequirements.map((req, i) => (
                  <p key={i} className="text-xs text-amber-600">{req}</p>
                ))}
              </div>
            )}

            <p className="text-xs text-blue-500 mt-3 font-medium">Click to open →</p>
          </div>
        </div>
      )}
    </div>
  )
}
