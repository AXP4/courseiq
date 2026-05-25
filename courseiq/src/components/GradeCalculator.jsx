import { useState } from 'react'
import { getComponentResult, calculateCurrentGrade, calculateNeeded } from '../utils/gradeCalculator'

export default function GradeCalculator({ course }) {
  const components = course.gradingComponents || []
  const totalWeight = components.reduce((s, c) => s + c.weight, 0)

  // scores[compName] = array of length totalCount, each null or number string
  const [scores, setScores] = useState(() => {
    const init = {}
    components.forEach(c => {
      init[c.name] = Array(Math.max(1, c.totalCount || 1)).fill('')
    })
    return init
  })
  const [target, setTarget] = useState('')

  const setScore = (compName, idx, val) => {
    setScores(prev => {
      const arr = [...(prev[compName] || [])]
      arr[idx] = val
      return { ...prev, [compName]: arr }
    })
  }

  const { coursePoints, filledWeight } = calculateCurrentGrade(components, scores)
  const currentDisplayPct = filledWeight > 0
    ? ((coursePoints / totalWeight) * 100).toFixed(1)
    : null

  const neededResult = target !== '' && !isNaN(Number(target))
    ? calculateNeeded(components, scores, Number(target))
    : null

  return (
    <div className="space-y-6">
      {/* Mandatory minimum warnings */}
      {components.filter(c => c.mandatoryMinimum !== null && c.mandatoryMinimum !== undefined).map((c, i) => (
        <div key={i} className="bg-amber-50 border border-amber-300 rounded-xl p-4 flex gap-3">
          <span className="text-amber-500 text-lg flex-shrink-0">⚠</span>
          <div>
            <p className="font-semibold text-amber-800 text-sm">{c.name}: Mandatory Minimum</p>
            <p className="text-amber-700 text-sm mt-0.5">
              You must score at least <strong>{c.mandatoryMinimum}%</strong> on this component to pass the course.
              {c.mandatoryMinimumNote && ` ${c.mandatoryMinimumNote}`}
            </p>
          </div>
        </div>
      ))}

      {/* Score inputs */}
      <div className="space-y-4">
        {components.map(comp => {
          const compScores = scores[comp.name] || []
          const result = getComponentResult(comp, compScores)
          const count = Math.max(1, comp.totalCount || 1)

          return (
            <div key={comp.name} className="bg-gray-50 rounded-xl p-4">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <span className="font-semibold text-gray-800 text-sm">{comp.name}</span>
                  <span className="text-xs text-gray-500 ml-2">({comp.weight}% of grade)</span>
                  {comp.dropLowest && (
                    <span className="text-xs bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded ml-2">
                      drop lowest
                    </span>
                  )}
                </div>
                {result.grade !== null && (
                  <span className="text-sm font-bold text-gray-700">
                    {result.grade.toFixed(1)}%
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {Array.from({ length: count }).map((_, idx) => {
                  const isDropped = result.droppedIdx === idx
                  return (
                    <div key={idx} className="relative">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.1"
                        value={compScores[idx] ?? ''}
                        onChange={e => setScore(comp.name, idx, e.target.value)}
                        placeholder={count > 1 ? `#${idx + 1}` : 'Score'}
                        className={`w-full border rounded-lg px-2 py-1.5 text-sm text-center focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                          isDropped
                            ? 'border-red-300 bg-red-50 text-red-400 line-through'
                            : 'border-gray-200 bg-white'
                        }`}
                      />
                      {isDropped && (
                        <span className="absolute -top-1 -right-1 bg-red-500 text-white text-xs w-4 h-4 rounded-full flex items-center justify-center leading-none">
                          ✕
                        </span>
                      )}
                    </div>
                  )
                })}
              </div>

              {result.droppedIdx !== null && (
                <p className="text-xs text-red-500 mt-2">
                  Lowest score dropped (marked with ✕). Best {comp.countedCount} of {comp.totalCount} counted.
                </p>
              )}

              {comp.mandatoryMinimum !== null && comp.mandatoryMinimum !== undefined && result.grade !== null && result.grade < comp.mandatoryMinimum && (
                <p className="text-xs text-red-600 font-medium mt-2">
                  ⚠ Below mandatory minimum of {comp.mandatoryMinimum}%
                </p>
              )}
            </div>
          )
        })}
      </div>

      {/* Current grade summary */}
      <div className="bg-white border border-gray-200 rounded-xl p-5">
        <div className="flex items-center justify-between mb-1">
          <span className="font-semibold text-gray-700">Current course grade</span>
          <span className="text-2xl font-bold text-gray-900">
            {currentDisplayPct !== null ? `${currentDisplayPct}%` : '—'}
          </span>
        </div>
        <p className="text-xs text-gray-400">
          Based on {filledWeight}% of course weight completed
        </p>

        {/* Progress bar */}
        <div className="mt-3 h-2 bg-gray-100 rounded-full overflow-hidden">
          <div
            className="h-full rounded-full transition-all"
            style={{
              width: `${Math.min(100, filledWeight)}%`,
              backgroundColor: course.color?.bg || '#3B82F6',
            }}
          />
        </div>
      </div>

      {/* Target calculator */}
      <div className="bg-white border border-gray-200 rounded-xl p-5">
        <h3 className="font-semibold text-gray-800 mb-4">What do I need?</h3>
        <div className="flex gap-3 items-center mb-4">
          <label className="text-sm text-gray-600 flex-shrink-0">Target grade:</label>
          <input
            type="number"
            min="0"
            max="100"
            value={target}
            onChange={e => setTarget(e.target.value)}
            placeholder="e.g. 80"
            className="flex-1 border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <span className="text-sm text-gray-600">%</span>
        </div>

        {neededResult && (
          <div>
            {neededResult.isDone ? (
              <div className="bg-gray-50 rounded-xl p-4">
                <p className="text-sm font-medium text-gray-700">
                  All components filled. Final grade:{' '}
                  <strong>{neededResult.actual.toFixed(1)}%</strong>
                </p>
              </div>
            ) : neededResult.isImpossible ? (
              <div className="bg-red-50 border border-red-200 rounded-xl p-4">
                <p className="text-red-700 text-sm font-medium">
                  Even if you get 100% on remaining components, your maximum possible grade is{' '}
                  <strong>{neededResult.maxPossible.toFixed(1)}%</strong>.
                  Consider adjusting your target.
                </p>
              </div>
            ) : (
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
                <p className="text-blue-800 text-sm">
                  You need an average of{' '}
                  <strong className="text-blue-900 text-lg">{neededResult.needed.toFixed(1)}%</strong>{' '}
                  on your remaining components to reach {target}%.
                </p>
                <p className="text-xs text-blue-600 mt-1">
                  Maximum possible: {neededResult.maxPossible.toFixed(1)}%
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
