import { useCallback, useEffect, useRef, useState } from 'react'
import type { Component, SavedCourse, Score, Scores } from '../types.ts'
import { messageOf } from '../utils/api.ts'
import { countingText, minimumPercent } from '../utils/course.ts'
import { boxCount, boxLabels, componentResult, isOpenEnded, isPointsCap, letterFor, neededFor, pointsOf, standingOf } from '../utils/grades.ts'

/** Saves shortly after the last change, and at once when the student leaves */
function useAutosave(save: (scores: Scores) => Promise<unknown>) {
  const [status, setStatus] = useState('')
  const waiting = useRef<{ scores: Scores; timer: number } | null>(null)
  const latestSave = useRef(save)
  latestSave.current = save

  const flush = useCallback(() => {
    const job = waiting.current
    if (!job) return
    clearTimeout(job.timer)
    waiting.current = null
    latestSave.current(job.scores).then(
      () => { if (!waiting.current) setStatus('Saved') },
      e => setStatus(`Not saved. ${messageOf(e)} Change a mark to try again.`))
  }, [])

  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') flush() }
    document.addEventListener('visibilitychange', onHide)
    return () => { document.removeEventListener('visibilitychange', onHide); flush() }
  }, [flush])

  const schedule = (scores: Scores) => {
    clearTimeout(waiting.current?.timer)
    waiting.current = { scores, timer: window.setTimeout(flush, 600) }
    setStatus('Saving…')
  }
  return { status, schedule }
}

const isOutside = (mark: string) => mark !== '' && (Number(mark) < 0 || Number(mark) > 100)

function Mark({ value, onChange, label, dropped, className }: { value: string; onChange: (mark: string) => void; label: string; dropped?: boolean; className: string }) {
  const look = dropped ? 'border-red-300 bg-red-50 text-red-400 line-through focus:ring-red-400'
    : isOutside(value) ? 'border-red-400 bg-red-50 focus:ring-red-400' : 'border-gray-200 bg-white focus:ring-blue-500'
  return (
    <input type="number" min={0} max={100} step="any" aria-label={label} value={value} onChange={e => onChange(e.target.value.slice(0, 12))}
      onBlur={() => { if (isOutside(value)) onChange(Number(value) < 0 ? '0' : '100') }}
      className={`border rounded-lg px-2 py-1.5 text-sm text-center focus:outline-none focus:ring-2 ${className} ${look}`} />
  )
}

function ComponentCard({ c, minimum, entry, onChange }: { c: Component; minimum: number | null; entry: Score; onChange: (entry: Score) => void }) {
  const result = componentResult(c, entry)
  const count = boxCount(c, entry)
  const labels = boxLabels(c, count)
  const items = Array.from({ length: count }, (_, i) => entry.items[i] ?? '')
  const setItems = (next: string[]) => onChange({ ...entry, items: next })
  const setItem = (box: number, mark: string) => setItems(items.map((m, i) => i === box ? mark : m))
  const overall = entry.mode === 'overall'
  const counting = countingText(c)

  return (
    <section aria-label={c.name} className="bg-white border border-gray-200 rounded-xl p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 mb-3">
        <div className="flex-1 min-w-0">
          <span className="font-semibold text-gray-800 text-sm">{c.name}</span>
          <span className="text-xs text-gray-500 ml-2">({c.weight_percent ?? '?'}% of grade)</span>
          {counting && !overall && <span className="text-xs bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded ml-2">{counting}</span>}
        </div>
        {(count > 1 || overall) && (
          <div role="group" aria-label="How to enter marks" className="flex rounded-lg border border-gray-200 overflow-hidden text-xs font-medium">
            {(['items', 'overall'] as const).map(mode => (
              <button key={mode} aria-pressed={entry.mode === mode} onClick={() => onChange({ ...entry, mode })}
                className={`px-2.5 py-1 ${entry.mode === mode ? 'bg-blue-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-100'}`}>
                {mode === 'items' ? 'Each item' : 'Overall %'}
              </button>
            ))}
          </div>
        )}
        <span className="text-sm font-bold text-gray-700 w-16 text-right">{result.grade === null ? '—' : `${result.grade.toFixed(1)}%`}</span>
      </div>

      {overall ? (
        <div className="flex items-center gap-2 text-xs text-gray-500">
          <Mark label={`${c.name} overall`} value={entry.overall} onChange={mark => onChange({ ...entry, overall: mark })} className="w-24" />
          % (the total D2L shows for this part; it counts as is, nothing is dropped)
        </div>
      ) : (
        <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
          {items.map((mark, i) => (
            <div key={i}>
              {labels[i] && <span className="block text-xs text-gray-400 text-center leading-tight truncate mb-0.5" title={labels[i]}>{labels[i]}</span>}
              {isPointsCap(c) ? (
                <select aria-label={labels[i] || c.name} value={mark} onChange={e => setItem(i, e.target.value)} className="w-full border border-gray-200 bg-white rounded-lg px-1 py-1.5 text-sm text-center">
                  <option value="">–</option>
                  {Array.from({ length: pointsOf(c, i) + 1 }, (_, v) => <option key={v} value={v}>{v} / {pointsOf(c, i)}</option>)}
                </select>
              ) : <Mark label={labels[i] || c.name} value={mark} dropped={result.dropped.has(i)} onChange={m => setItem(i, m)} className="w-full" />}
            </div>
          ))}
        </div>
      )}

      {!overall && isOpenEnded(c) && count < 100 && <button onClick={() => setItems([...items, ''])} className="mt-2 text-xs text-blue-500 hover:text-blue-700">+ Add a mark</button>}
      {result.points !== undefined && <p className="text-xs text-gray-500 mt-2">{result.points} points earned{result.points > c.points_max! && `, capped at ${c.points_max}`}.</p>}
      {result.dropped.size > 0 && <p className="text-xs text-red-500 mt-2">{result.dropped.size} lowest dropped.</p>}
      {minimum !== null && (
        <p className={`text-xs mt-2 ${result.grade !== null && result.grade < minimum ? 'text-red-600 font-medium' : 'text-amber-700'}`}>⚠ You need at least {minimum}% here to pass the course.</p>
      )}
    </section>
  )
}

const EMPTY: Score = { mode: 'items', overall: '', items: [] }

export default function GradeCalculator({ course, onSave }: { course: SavedCourse; onSave: (scores: Scores) => Promise<unknown> }) {
  const { data } = course
  const [scores, setScores] = useState(course.scores)
  const [target, setTarget] = useState('')
  const { status, schedule } = useAutosave(onSave)

  const change = (name: string, entry: Score) => {
    const next = { ...scores, [name]: entry }
    setScores(next)
    schedule(next)
  }

  const standing = standingOf(data, scores)
  const { earned, entered, total } = standing
  const grade = entered > 0 ? earned / total * 100 : null
  const isComplete = grade !== null && entered >= total - 0.001
  const letter = isComplete ? letterFor(data, grade) : null
  const needed = target !== '' && total > 0 ? neededFor(Number(target), standing) : null

  const answer = () => {
    if (!needed) return null
    if (needed.average === null) return ['bg-gray-50 border-gray-200 text-gray-700', <>Every component has marks. Your grade is <strong>{needed.lowest.toFixed(1)}%</strong>.</>] as const
    if (needed.average <= 0) return ['bg-green-50 border-green-200 text-green-800', <>You already have it: whatever comes next, you'll end with at least <strong>{needed.lowest.toFixed(1)}%</strong>.</>] as const
    if (needed.average > 100) return ['bg-red-50 border-red-200 text-red-700', <>That's out of reach now. The most you can get is <strong>{needed.highest.toFixed(1)}%</strong>.</>] as const
    return ['bg-blue-50 border-blue-200 text-blue-800', <>You need an average of <strong className="text-lg">{needed.average.toFixed(1)}%</strong> on the components you haven't started to reach {target}%. The most you can get is {needed.highest.toFixed(1)}%.</>] as const
  }
  const [look, text] = answer() ?? []

  return (
    <div className="space-y-6">
      <p role="status" className={`text-xs text-right h-4 ${status.startsWith('Not') ? 'text-red-600' : 'text-gray-400'}`}>{status}</p>
      <div className="space-y-4">
        {data.grading_components.map((c, i) => (
          <ComponentCard key={i} c={c} minimum={minimumPercent(data, c)} entry={scores[c.name] ?? EMPTY} onChange={entry => change(c.name, entry)} />
        ))}
      </div>

      <section className="bg-white border border-gray-200 rounded-xl p-5">
        <div className="flex items-center justify-between mb-1">
          <span className="font-semibold text-gray-700">{isComplete ? 'Final course grade' : 'Earned so far'}</span>
          <span className="text-2xl font-bold text-gray-900">{grade === null ? '—' : `${grade.toFixed(1)}%`}{letter && <span className="ml-2 text-lg text-gray-500">{letter}</span>}</span>
        </div>
        <p className="text-xs text-gray-400">Marks entered for {Math.round(entered * 100) / 100}% of the course. Once a component has a mark, its empty boxes count as 0.</p>
        <div className="mt-3 h-2 bg-gray-100 rounded-full overflow-hidden">
          <div className="h-full rounded-full transition-all" style={{ width: `${Math.min(100, entered)}%`, backgroundColor: course.color.bg }} />
        </div>
      </section>

      <section className="bg-white border border-gray-200 rounded-xl p-5">
        <h3 className="font-semibold text-gray-800 mb-4">What do I need?</h3>
        <label className="flex gap-3 items-center text-sm text-gray-600">Target grade:
          <input type="number" min={0} max={100} value={target} onChange={e => setTarget(e.target.value)} placeholder="e.g. 80"
            className="flex-1 border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500" />%
        </label>
        {text && <p className={`mt-4 rounded-xl p-4 text-sm border ${look}`}>{text}</p>}
      </section>
    </div>
  )
}
