import { useState } from 'react'
import { getComponentResult, getPointsCapResult, isPointsCap, calculateCurrentGrade, calculateNeeded } from '../utils/gradeCalculator'

// Returns an array of per-slot max point values for a points-cap component,
// derived from lab assessments that carry points_value. Falls back to 1 per slot.
function getSlotPointValues(comp, assessments) {
  const pts = (assessments || []).filter(a => a.points_value != null && a.type === 'lab')
  return Array.from({ length: comp.totalCount || pts.length || 1 }, (_, i) =>
    pts[i]?.points_value ?? 1
  )
}

// Guess the assessment type a gradingComponent maps to, from its name.
function _guessCompType(name) {
  const l = (name || '').toLowerCase()
  if (l.includes('lab') || l.includes('exercise') || l.includes('deliverable')) return 'lab'
  if (l.includes('quiz')) return 'quiz'
  if (l.includes('exam')) return 'exam'
  return 'assignment'
}

// Builds per-slot label arrays for every component in the list, by matching
// assessments to component slots in order (type-based, consumed in sequence).
// Returns { [compName]: string[] | null } — null means fall back to #N labels.
function buildSlotLabels(components, assessments) {
  const result = {}
  const usedNames = new Set()
  for (const comp of components) {
    const count = comp.totalCount || 1
    if (count <= 1) { result[comp.name] = null; continue }
    const type = isPointsCap(comp) ? 'lab' : _guessCompType(comp.name)
    const matching = (assessments || [])
      .filter(a => a.type === type && a.name && !usedNames.has(a.name))
      .slice(0, count)
    if (matching.length === count) {
      matching.forEach(a => usedNames.add(a.name))
      result[comp.name] = matching.map(a => a.name)
    } else {
      result[comp.name] = null
    }
  }
  return result
}

export default function GradeCalculator({ course }) {
  const components = course.gradingComponents || []
  const totalWeight = components.reduce((s, c) => s + c.weight, 0)

  // scores[compName] = array of length totalCount, each null or number string
  const [scores, setScores] = useState(() => {
    const init = {}
    components.forEach(c => {
      if (isPointsCap(c)) {
        init[c.name] = Array(Math.max(1, c.totalCount || 1)).fill('')
      } else if (c.unknownTotal) {
        const dropCount = c.totalCount || 0
        init[c.name] = Array(Math.max(2, dropCount + 1)).fill('')
      } else {
        init[c.name] = Array(Math.max(1, c.totalCount || 1)).fill('')
      }
    })
    return init
  })
  const [target, setTarget] = useState('')

  const setScore = (compName, idx, val) => {
    setScores(prev => {
      const arr = [...(prev[compName] || [])]
      arr[idx] = val  // store raw string; clamping happens on blur
      return { ...prev, [compName]: arr }
    })
  }

  const clampScore = (compName, idx, val) => {
    if (val === '') return
    const n = Number(val)
    if (isNaN(n)) return
    const clamped = Math.min(100, Math.max(0, n))
    if (clamped !== n) setScore(compName, idx, String(clamped))
  }

  const isOutOfRange = val => {
    if (val === '' || val === null || val === undefined) return false
    const n = Number(val)
    return !isNaN(n) && (n < 0 || n > 100)
  }

  const addField = (compName) => {
    setScores(prev => ({ ...prev, [compName]: [...(prev[compName] || []), ''] }))
  }

  const removeField = (compName, idx) => {
    setScores(prev => {
      const arr = [...(prev[compName] || [])]
      arr.splice(idx, 1)
      return { ...prev, [compName]: arr }
    })
  }

  const slotLabels = buildSlotLabels(components, course.assessments)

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
          const isUnknownTotal = comp.unknownTotal || !comp.countedCount
          const count = isUnknownTotal ? compScores.length : Math.max(1, comp.totalCount || 1)

          const pointsCap = isPointsCap(comp)
        const pcResult  = pointsCap ? getPointsCapResult(comp, compScores) : null

        return (
            <div key={comp.name} className="bg-gray-50 rounded-xl p-4">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <span className="font-semibold text-gray-800 text-sm">{comp.name}</span>
                  <span className="text-xs text-gray-500 ml-2">({comp.weight}% of grade)</span>
                  {pointsCap ? (
                    <span className="text-xs bg-purple-100 text-purple-700 px-1.5 py-0.5 rounded ml-2">
                      Up to {comp.pointsMax}/{comp.pointsAvailable} pts
                    </span>
                  ) : comp.dropLowest && (
                    <span className="text-xs bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded ml-2">
                      {isUnknownTotal
                        ? `Lowest ${comp.totalCount} dropped`
                        : `Best ${comp.countedCount} of ${comp.totalCount}`
                      }
                    </span>
                  )}
                </div>
                {pointsCap ? (
                  pcResult.pointsEarned > 0 && (
                    <span className="text-sm font-bold text-gray-700">
                      {Math.min(pcResult.pointsEarned, comp.pointsMax)}/{comp.pointsMax} pts
                    </span>
                  )
                ) : result.grade !== null && (
                  <span className="text-sm font-bold text-gray-700">
                    {result.grade.toFixed(1)}%
                  </span>
                )}
              </div>

              {pointsCap ? (
                // Points-cap mode: dropdown per slot, options 0→slotMax
                (() => {
                  const slotMaxes = getSlotPointValues(comp, course.assessments)
                  const labels    = slotLabels[comp.name]
                  return (
                    <div className="space-y-2">
                      <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                        {Array.from({ length: count }).map((_, idx) => {
                          const slotMax = slotMaxes[idx] ?? 1
                          const label   = labels?.[idx] ?? null
                          return (
                            <div key={idx} className="flex flex-col items-center gap-0.5">
                              {label && (
                                <span className="text-xs text-gray-400 text-center leading-tight truncate w-full" title={label}>
                                  {label}
                                </span>
                              )}
                              <select
                                value={compScores[idx] ?? ''}
                                onChange={e => setScore(comp.name, idx, e.target.value)}
                                className="w-full border border-gray-200 bg-white rounded-lg px-1 py-1.5 text-sm text-center focus:outline-none focus:ring-2 focus:ring-purple-400"
                              >
                                <option value="">-</option>
                                {Array.from({ length: slotMax + 1 }, (_, v) => (
                                  <option key={v} value={v}>{v}</option>
                                ))}
                              </select>
                              {slotMax > 1 && (
                                <span className="text-xs text-purple-400">/{slotMax} pts</span>
                              )}
                            </div>
                          )
                        })}
                      </div>
                      {pcResult.pointsEarned > 0 && (
                        <p className="text-xs text-purple-600 mt-1">
                          {pcResult.pointsEarned} pts earned
                          {pcResult.pointsEarned > comp.pointsMax && ` — capped at ${comp.pointsMax}`}
                          {` → ${pcResult.grade.toFixed(1)}% of this component`}
                        </p>
                      )}
                    </div>
                  )
                })()
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                  {Array.from({ length: count }).map((_, idx) => {
                    const isDropped = result.droppedIdxs?.has(idx)
                    const label = slotLabels[comp.name]?.[idx] ?? null
                    return (
                      <div key={idx} className="relative group">
                        {label && (
                          <span className="block text-xs text-gray-400 text-center leading-tight truncate mb-0.5" title={label}>
                            {label}
                          </span>
                        )}
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.1"
                          value={compScores[idx] ?? ''}
                          onChange={e => setScore(comp.name, idx, e.target.value)}
                          onBlur={e => clampScore(comp.name, idx, e.target.value)}
                          placeholder={count > 1 && !label ? `#${idx + 1}` : ''}
                          className={`w-full border rounded-lg px-2 py-1.5 text-sm text-center focus:outline-none focus:ring-2 ${
                            isDropped
                              ? 'border-red-300 bg-red-50 text-red-400 line-through focus:ring-red-400'
                              : isOutOfRange(compScores[idx])
                                ? 'border-red-400 bg-red-50 focus:ring-red-400'
                                : 'border-gray-200 bg-white focus:ring-blue-500'
                          }`}
                        />
                        {isDropped && (
                          <span className="absolute -top-1 -right-1 bg-red-500 text-white text-xs w-4 h-4 rounded-full flex items-center justify-center leading-none pointer-events-none">
                            ✕
                          </span>
                        )}
                        {isUnknownTotal && count > 1 && (
                          <button
                            onClick={() => removeField(comp.name, idx)}
                            className="absolute -top-1 -right-1 w-4 h-4 rounded-full text-xs items-center justify-center leading-none hidden group-hover:flex bg-gray-400 hover:bg-red-500 text-white transition-colors"
                            title="Remove entry"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}

              {isUnknownTotal && (
                <button
                  onClick={() => addField(comp.name)}
                  className="mt-2 text-xs text-blue-500 hover:text-blue-700 flex items-center gap-1"
                >
                  + Add entry
                </button>
              )}

              {result.droppedIdxs?.size > 0 && (
                <p className="text-xs text-red-500 mt-2">
                  {result.droppedIdxs.size} lowest {result.droppedIdxs.size === 1 ? 'score' : 'scores'} dropped (marked ✕).
                  {!isUnknownTotal && ` Best ${comp.countedCount} of ${comp.totalCount} counted.`}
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
            ) : neededResult.isAlreadyAchieved ? (
              <div className="bg-green-50 border border-green-200 rounded-xl p-4">
                <p className="text-green-800 text-sm font-medium">
                  You have already achieved this grade! No matter what you score on remaining
                  components, you will reach at least{' '}
                  <strong>{neededResult.minPossible.toFixed(1)}%</strong>.
                </p>
              </div>
            ) : neededResult.isImpossible ? (
              <div className="bg-red-50 border border-red-200 rounded-xl p-4">
                <p className="text-red-700 text-sm font-medium">
                  This grade is no longer achievable. Maximum possible grade is{' '}
                  <strong>{neededResult.maxPossible.toFixed(1)}%</strong>.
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
