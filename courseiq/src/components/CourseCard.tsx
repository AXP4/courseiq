import { useState } from 'react'
import type { SavedCourse } from '../types.ts'
import { lecturersOf, ruleText } from '../utils/course.ts'

export default function CourseCard({ course, onOpen, onDelete }: { course: SavedCourse; onOpen: () => void; onDelete: () => void }) {
  const [hover, setHover] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const { color, data } = course

  return (
    <div className="relative bg-white rounded-2xl border border-gray-200 shadow-sm hover:shadow-md transition-all cursor-pointer"
      onMouseEnter={() => setHover(true)} onMouseLeave={() => { setHover(false); setConfirming(false) }}
      onClick={() => confirming ? setConfirming(false) : onOpen()}>
      <div className="h-2 w-full rounded-t-2xl" style={{ backgroundColor: color.bg }} />
      <div className="p-5">
        <div className="flex items-start justify-between">
          <div className="flex-1 min-w-0">
            <span className="inline-block text-xs font-bold px-2 py-0.5 rounded-md mb-2" style={{ backgroundColor: color.light, color: color.text }}>{data.course_code}</span>
            <h3 className="font-semibold text-gray-900 text-sm leading-tight line-clamp-2">
              <button onClick={e => { e.stopPropagation(); onOpen() }} className="text-left">{data.course_name}</button>
            </h3>
          </div>
          <button onClick={e => { e.stopPropagation(); if (confirming) onDelete(); else setConfirming(true) }}
            aria-label={confirming ? 'Confirm delete' : `Delete ${data.course_code}`}
            className={`ml-2 flex-shrink-0 text-xs px-2 py-1 rounded transition-colors ${confirming ? 'bg-red-100 text-red-700 font-semibold' : 'text-gray-400 hover:text-red-500 hover:bg-red-50'}`}>
            {confirming ? 'Delete?' : '✕'}
          </button>
        </div>
        <p className="text-xs text-gray-500 mt-2">{lecturersOf(course).map(p => p.name).join(', ') || 'Unknown instructor'}</p>
      </div>

      {hover && !confirming && (
        <div className="absolute left-0 right-0 bottom-full mb-2 z-20 mx-2 pointer-events-none bg-white border border-gray-200 rounded-xl shadow-xl p-4">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Grade Breakdown</p>
          <div className="space-y-1">
            {data.grading_components.map((c, i) => (
              <div key={i} className="flex justify-between items-center">
                <span className="text-xs text-gray-700 truncate mr-2">{c.name}</span>
                <span className="text-xs font-bold flex-shrink-0" style={{ color: color.text }}>{c.weight_percent ?? '?'}%</span>
              </div>
            ))}
          </div>
          {data.pass_conditions.length > 0 && (
            <div className="mt-3 pt-3 border-t border-gray-100">
              <p className="text-xs font-semibold text-amber-700 mb-1">⚠ Passing Requirements</p>
              {data.pass_conditions.map((p, i) => <p key={i} className="text-xs text-amber-600">{ruleText(p)}</p>)}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
