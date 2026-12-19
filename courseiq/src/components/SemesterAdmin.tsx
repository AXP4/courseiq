import { useState, type FormEvent } from 'react'
import type { Season, Semester, SemesterDates } from '../types.ts'
import { api, messageOf } from '../utils/api.ts'
import { shortDate } from '../utils/dates.ts'
import { labelOf, SEASONS, suggestedDates } from '../utils/semesters.ts'

const FIELDS: [keyof SemesterDates, string][] = [
  ['firstDayOfClasses', 'First day of classes'], ['lastDayOfClasses', 'Last day of classes'],
  ['startOfExams', 'First day of exams'], ['endOfExams', 'Last day of exams'],
  ['termBreakStart', 'Term break starts'], ['termBreakEnd', 'Term break ends'],
]
const input = 'w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white mt-1 focus:outline-none focus:ring-2 focus:ring-blue-500'
const seasonNow = (): Season => { const m = new Date().getMonth(); return m < 4 ? 'Winter' : m < 6 ? 'Spring' : m < 8 ? 'Summer' : 'Fall' }

type Props = { semesters: Semester[]; onSaved: (semester: Semester) => void; onDeleted: (id: string) => void; onBack: () => void }

/** The admin sets each semester's dates once; every student's calendar uses them */
export default function SemesterAdmin({ semesters, onSaved, onDeleted, onBack }: Props) {
  const [season, setSeason] = useState(seasonNow)
  const [year, setYear] = useState(() => new Date().getFullYear())
  const [edits, setEdits] = useState<SemesterDates | null>(null) // null = nothing typed yet
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const existing = semesters.find(s => s.season === season && s.year === year)
  const suggestion = suggestedDates(season, year >= 2020 && year <= 2100 ? year : 2026)
  const dates: SemesterDates = edits ?? existing ?? suggestion.dates

  const show = (nextSeason: Season, nextYear: number) => { setSeason(nextSeason); setYear(nextYear); setEdits(null); setMessage(null) }

  const save = async (e: FormEvent) => {
    e.preventDefault()
    try {
      onSaved(await api.saveSemester(season, year, Object.fromEntries(FIELDS.map(([key]) => [key, dates[key]])) as SemesterDates))
      setEdits(null)
      setMessage({ ok: true, text: `${labelOf({ season, year })} is saved. Everyone's calendar now uses these dates.` })
    } catch (e) { setMessage({ ok: false, text: messageOf(e) }) }
  }

  const remove = async (semester: Semester) => {
    if (!window.confirm(`Delete ${labelOf(semester)}?`)) return
    try {
      await api.deleteSemester(semester.id)
      onDeleted(semester.id)
      setEdits(null)
      setMessage({ ok: true, text: `${labelOf(semester)} is deleted.` })
    } catch (e) { setMessage({ ok: false, text: messageOf(e) }) }
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200 px-6 py-4 flex items-center gap-4">
        <button onClick={onBack} className="text-gray-500 hover:text-gray-700 p-1 rounded">← Back</button>
        <h1 className="text-xl font-bold text-gray-900">Semester dates</h1>
      </header>
      <main className="max-w-xl mx-auto px-6 py-8 space-y-6">
        {semesters.length > 0 && (
          <div className="bg-white rounded-2xl border border-gray-200 divide-y divide-gray-100 shadow-sm overflow-hidden">
            {semesters.map(s => (
              <button key={s.id} onClick={() => show(s.season, s.year)}
                className={`w-full flex justify-between px-5 py-3 text-sm hover:bg-gray-50 ${s === existing ? 'font-semibold text-blue-700' : 'text-gray-700'}`}>
                <span>{labelOf(s)}</span>
                <span className="text-gray-400 font-normal">{shortDate(s.firstDayOfClasses)} – {shortDate(s.lastDayOfClasses)}</span>
              </button>
            ))}
          </div>
        )}

        <form onSubmit={save} className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm space-y-4">
          <div className="grid grid-cols-2 gap-3 text-xs font-medium text-gray-500">
            <label>Season
              <select value={season} onChange={e => show(e.target.value as Season, year)} className={input}>{SEASONS.map(s => <option key={s}>{s}</option>)}</select>
            </label>
            <label>Year
              <input type="number" min={2020} max={2100} required value={year || ''} onChange={e => show(season, Number(e.target.value))} className={input} />
            </label>
          </div>
          <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
            {existing ? 'These are the dates students see now.' : suggestion.published ? "Filled in from the Registrar's page on Dec 19, 2026." : 'These are only typical dates.'}{' '}
            Check them against <a href="https://www.ucalgary.ca/registrar/dates" target="_blank" rel="noreferrer" className="underline font-medium">UCalgary's academic dates</a> before saving.
          </p>
          <div className="grid grid-cols-2 gap-3 text-xs font-medium text-gray-500">
            {FIELDS.map(([key, label]) => (
              <label key={key}>{label}
                <input type="date" required={key === 'firstDayOfClasses' || key === 'lastDayOfClasses'} value={dates[key] ?? ''} className={input}
                  onChange={e => { setEdits({ ...dates, [key]: e.target.value || null } as SemesterDates); setMessage(null) }} />
              </label>
            ))}
          </div>
          {message && <p role="status" className={`text-sm ${message.ok ? 'text-green-700' : 'text-red-600'}`}>{message.text}</p>}
          <button className="w-full bg-blue-600 text-white py-3 rounded-xl font-semibold hover:bg-blue-700 transition-colors">
            {existing ? 'Update' : 'Save'} {season} {year || ''}
          </button>
          {existing && (
            <button type="button" onClick={() => remove(existing)} className="w-full text-sm text-red-600 hover:text-red-700 hover:underline">
              Delete {labelOf(existing)}
            </button>
          )}
        </form>
      </main>
    </div>
  )
}
