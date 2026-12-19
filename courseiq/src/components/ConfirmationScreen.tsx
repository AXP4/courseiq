import { useState } from 'react'
import type { Child, Component, Course, Draft, Person, SavedCourse, Semester } from '../types.ts'
import { messageOf } from '../utils/api.ts'
import { kindOf, minimumPercent, newChild, newComponent, ruleText, totalWeight, weightsAreOff } from '../utils/course.ts'
import { changeChild, readDates, withDates, type Ref } from '../utils/schedule.ts'
import DateFields from './DateFields.tsx'
import { canRepeat } from './UndatedItems.tsx'

const input = 'border border-gray-200 rounded-lg px-3 py-1.5 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500'

function Text({ label, value, onChange }: { label: string; value: string | null; onChange: (value: string | null) => void }) {
  return (
    <label className="block text-xs font-medium text-gray-500">{label}
      <input value={value ?? ''} onChange={e => onChange(e.target.value || null)} className={`${input} w-full mt-0.5 text-sm text-gray-900`} />
    </label>
  )
}
function Num({ label, value, onChange }: { label: string; value: number | null; onChange: (value: number | null) => void }) {
  return (
    <label className="flex items-center gap-1 text-xs text-gray-600">{label}
      <input type="number" step="any" min={0} value={value ?? ''} placeholder="?" onChange={e => onChange(e.target.value === '' ? null : Number(e.target.value))}
        className="border border-gray-200 rounded-lg w-16 px-2 py-1 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500" />
    </label>
  )
}
const Remove = ({ what, onClick }: { what: string; onClick: () => void }) =>
  <button onClick={onClick} aria-label={`Remove ${what}`} className="text-red-400 hover:text-red-600 text-sm flex-shrink-0">✕</button>

function Heading({ title, onAdd }: { title: string; onAdd?: () => void }) {
  return (
    <div className="flex items-center justify-between mb-3">
      <h3 className="font-semibold text-gray-700 text-sm">{title}</h3>
      {onAdd && <button onClick={onAdd} className="text-xs text-blue-600 hover:text-blue-800">+ Add</button>}
    </div>
  )
}

const replaced = <T,>(list: T[], index: number, changes: Partial<T>) => list.map((item, i) => i === index ? { ...item, ...changes } : item)
const removed = <T,>(list: T[], index: number) => list.filter((_, i) => i !== index)
const newPerson = (role: 'lectures' | 'labs'): Person =>
  ({ name: '', email: null, phone: null, office: null, office_hours: null, sections: { lectures: [], labs: [], tutorials: [], seminars: [], [role]: ['ALL'] } })

// Students think "6 quizzes, 5 count"; the other fields follow from that
function withCounts(c: Component, total: number | null, counted: number | null): Partial<Component> {
  if (c.unknown_total) return { total_count: total, dropped_count: total }
  const drops = total !== null && counted !== null && counted < total
  return {
    total_count: total, counted_count: counted, dropped_count: drops ? total - counted : null,
    counting_system: c.counting_system === 'points_cap' ? 'points_cap' : !drops ? 'all' : c.counting_system === 'best_x' ? 'best_x' : 'drop_lowest_x',
  }
}

// Keeps what is typed, so a half-typed date doesn't reset the other fields
function ItemDates({ draft, semester, item, onChange }: { draft: Draft; semester: Semester; item: Ref; onChange: (data: Course) => void }) {
  const { data } = draft
  const component = data.grading_components[item.component]
  const child = component.children[item.child]
  const [form, setForm] = useState(() => readDates(draft, item, semester))
  return (
    <DateFields value={form} kind={kindOf(child, component)} canRepeat={canRepeat(data, item) || form.repeat !== 'once'}
      onChange={next => { setForm(next); onChange(changeChild(data, item, old => withDates(old, next))) }} />
  )
}

type FormProps = { draft: Draft; semester: Semester; onChange: (data: Course) => void }

function Items({ draft, semester, index, onChange }: FormProps & { index: number }) {
  const { data } = draft
  const c = data.grading_components[index]
  const setChildren = (children: Child[]) => onChange({ ...data, grading_components: replaced(data.grading_components, index, { children }) })
  return (
    <details className="mt-3">
      <summary className="text-xs text-blue-600 cursor-pointer select-none">Dates ({c.children.length})</summary>
      <div className="mt-2 space-y-2">
        {c.children.map((child, k) => {
          return (
            <div key={k} className="border border-gray-200 rounded-lg p-3 bg-white space-y-2">
              <div className="flex gap-2 items-center">
                <input aria-label="Item name" placeholder="Name (e.g. Quiz 1)" value={child.name} className={`${input} flex-1 min-w-0`}
                  onChange={e => setChildren(replaced(c.children, k, { name: e.target.value }))} />
                <Remove what={child.name} onClick={() => setChildren(removed(c.children, k))} />
              </div>
              {child.date_source !== 'explicit' && child.date_hint && <p className="text-xs text-gray-400">Outline says: {child.date_hint}</p>}
              <ItemDates key={c.children.length} draft={draft} semester={semester} item={{ component: index, child: k }} onChange={onChange} />
            </div>
          )
        })}
        <button onClick={() => setChildren([...c.children, newChild(`${c.name} ${c.children.length + 1}`)])} className="text-xs text-blue-600 hover:text-blue-800">+ Add item</button>
      </div>
    </details>
  )
}

function CourseForm({ draft, semester, onChange }: FormProps) {
  const { data } = draft
  const set = (changes: Partial<Course>) => onChange({ ...data, ...changes })
  const setComponent = (i: number, changes: Partial<Component>) => set({ grading_components: replaced(data.grading_components, i, changes) })
  const total = totalWeight(data)

  const setMinimum = (c: Component, value: number | null) => {
    const others = data.pass_conditions.filter(p => !(p.condition === 'min_percent' && p.assessment_name?.toLowerCase() === c.name.toLowerCase()))
    set({ pass_conditions: value === null ? others : [...others, { assessment_name: c.name, condition: 'min_percent', value, note: null }] })
  }
  // Passing requirements refer to a component by its name
  const rename = (i: number, name: string) => {
    const old = data.grading_components[i].name
    set({
      grading_components: replaced(data.grading_components, i, { name }),
      pass_conditions: data.pass_conditions.map(p => old && p.assessment_name === old ? { ...p, assessment_name: name } : p),
    })
  }

  return (
    <div className="space-y-6">
      {data.outline_conflicts.length > 0 && (
        <section className="bg-amber-50 border border-amber-200 rounded-xl p-4">
          <h3 className="font-semibold text-amber-900 text-sm mb-1">Please double-check</h3>
          <ul className="list-disc pl-5 space-y-1 text-xs text-amber-900">{data.outline_conflicts.map((w, i) => <li key={i}>{w.topic}: {w.note}</li>)}</ul>
        </section>
      )}

      <section>
        <Heading title="Course" />
        <div className="grid grid-cols-2 gap-3">
          <Text label="Course code" value={data.course_code} onChange={course_code => set({ course_code })} />
          <Text label="Course name" value={data.course_name} onChange={course_name => set({ course_name })} />
        </div>
      </section>

      <section>
        <Heading title="Instructors" onAdd={() => set({ instructors: [...data.instructors, newPerson('lectures')] })} />
        <div className="space-y-3">
          {data.instructors.map((p, i) => {
            const change = (changes: Partial<Person>) => set({ instructors: replaced(data.instructors, i, changes) })
            return (
              <div key={i} className="flex gap-2 items-start">
                <div className="grid grid-cols-2 gap-3 flex-1">
                  <Text label="Name" value={p.name} onChange={name => change({ name: name ?? '' })} />
                  <Text label="Email" value={p.email} onChange={email => change({ email })} />
                  <Text label="Office" value={p.office} onChange={office => change({ office })} />
                  <Text label="Office hours" value={p.office_hours} onChange={office_hours => change({ office_hours })} />
                </div>
                <Remove what={p.name} onClick={() => set({ instructors: removed(data.instructors, i) })} />
              </div>
            )
          })}
        </div>
      </section>

      <section>
        <Heading title="Teaching assistants" onAdd={() => set({ teaching_assistants: [...data.teaching_assistants, newPerson('labs')] })} />
        {data.teaching_assistants.map((ta, i) => {
          const change = (changes: Partial<Person>) => set({ teaching_assistants: replaced(data.teaching_assistants, i, changes) })
          return (
            <div key={i} className="flex gap-2 items-center mb-2">
              <input aria-label="Name" placeholder="Name" value={ta.name} onChange={e => change({ name: e.target.value })} className={`${input} flex-1 min-w-0`} />
              <input aria-label="Email" placeholder="Email" value={ta.email ?? ''} onChange={e => change({ email: e.target.value || null })} className={`${input} flex-1 min-w-0`} />
              <Remove what={ta.name} onClick={() => set({ teaching_assistants: removed(data.teaching_assistants, i) })} />
            </div>
          )
        })}
      </section>

      <section>
        <Heading title="Grading" onAdd={() => set({ grading_components: [...data.grading_components, newComponent()] })} />
        {weightsAreOff(data)
          ? <p role="alert" className="text-xs mb-3 rounded-lg bg-amber-50 border border-amber-300 text-amber-800 font-medium px-3 py-2">⚠ The weights add up to {total}%, not 100%. Check them against your outline.</p>
          : <p className="text-xs mb-3 text-gray-400">Total weight: {total}%</p>}
        <div className="space-y-3">
          {data.grading_components.map((c, i) => (
            <div key={i} className="border border-gray-200 rounded-xl p-3 bg-gray-50">
              <div className="flex gap-2 items-center mb-2">
                <input aria-label="Component name" placeholder="Name" value={c.name} onChange={e => rename(i, e.target.value)} className={`${input} flex-1 min-w-0 font-semibold`} />
                <Num label="Weight %" value={c.weight_percent} onChange={weight_percent => setComponent(i, { weight_percent })} />
                <Remove what={c.name} onClick={() => set({ grading_components: removed(data.grading_components, i) })} />
              </div>
              <div className="flex gap-4 flex-wrap">
                <Num label={c.unknown_total ? 'Lowest dropped' : 'How many'} value={c.total_count}
                  onChange={n => setComponent(i, withCounts(c, n, c.counted_count === c.total_count ? n : c.counted_count))} />
                {!c.unknown_total && <Num label="How many count" value={c.counted_count} onChange={n => setComponent(i, withCounts(c, c.total_count, n))} />}
                <Num label="Minimum % to pass" value={minimumPercent(data, c)} onChange={n => setMinimum(c, n)} />
              </div>
              <Items draft={draft} semester={semester} index={i} onChange={onChange} />
            </div>
          ))}
        </div>
      </section>

      <section>
        <Heading title="Passing requirements" onAdd={() => set({ pass_conditions: [...data.pass_conditions, { assessment_name: null, condition: 'must_pass', value: null, note: '' }] })} />
        {data.pass_conditions.map((p, i) => (
          <div key={i} className="flex gap-2 mb-2">
            <input aria-label="Requirement" value={p.note ?? ruleText(p)} className={`${input} flex-1`}
              onChange={e => set({ pass_conditions: replaced(data.pass_conditions, i, { note: e.target.value }) })} />
            <Remove what="requirement" onClick={() => set({ pass_conditions: removed(data.pass_conditions, i) })} />
          </div>
        ))}
      </section>
    </div>
  )
}

type Props = {
  drafts: Draft[]
  semester: Semester
  onSave: (draft: Draft, savedNow: SavedCourse[]) => Promise<SavedCourse>
  onDone: (saved: SavedCourse[]) => void
  onCancel: () => void
}

export default function ConfirmationScreen({ drafts: initial, semester, onSave, onDone, onCancel }: Props) {
  const [drafts, setDrafts] = useState(initial)
  const [saved, setSaved] = useState<SavedCourse[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const saveAll = async () => {
    setBusy(true)
    setError('')
    const done = [...saved]
    const left = [...drafts]
    try {
      while (left.length) {
        done.push(await onSave(left[0], done))
        left.shift()
      }
      onDone(done)
    } catch (e) {
      // What was saved stays saved; trying again only sends the rest
      setSaved(done)
      setDrafts(left)
      setError(`${left[0].data.course_code ?? 'A course'} wasn't saved. ${messageOf(e)}`)
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200 px-6 py-4 flex flex-wrap gap-3 items-center justify-between sticky top-0 z-10">
        <div>
          <h1 className="text-lg font-bold text-gray-900">Check what we found</h1>
          <p className="text-xs text-gray-500">Fix anything that's wrong before saving.</p>
        </div>
        <div className="flex gap-3">
          <button onClick={() => saved.length ? onDone(saved) : onCancel()} disabled={busy} className="px-4 py-2 rounded-xl border border-gray-200 text-sm text-gray-700 hover:bg-gray-50">Cancel</button>
          <button onClick={saveAll} disabled={busy} className="px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50">
            {busy ? 'Saving…' : `Save ${drafts.length} course${drafts.length === 1 ? '' : 's'}`}
          </button>
        </div>
        {error && <p role="alert" className="w-full text-sm text-red-600">{error}</p>}
      </header>
      <main className="max-w-3xl mx-auto px-4 py-8 space-y-8">
        {drafts.map((draft, i) => (
          <div key={i} className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
            <div className="bg-blue-50 border-b border-blue-100 px-6 py-4">
              <h2 className="font-bold text-gray-900">{draft.data.course_code ?? 'Unknown code'} — {draft.data.course_name ?? 'Unknown course'}</h2>
              <p className="text-xs text-gray-500 mt-0.5">{draft.data.semester}</p>
            </div>
            <div className="p-6">
              <CourseForm draft={draft} semester={semester} onChange={data => setDrafts(list => replaced(list, i, { data }))} />
            </div>
          </div>
        ))}
      </main>
    </div>
  )
}
