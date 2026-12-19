import { useEffect, useRef, useState } from 'react'
import type { Draft, Semester } from '../types.ts'
import { api, ApiError, messageOf } from '../utils/api.ts'
import { typesToChoose, withItems } from '../utils/course.ts'
import { isDevMode } from '../utils/devMode.ts'
import { sampleCourse } from '../utils/sampleCourse.ts'
import { labelOf } from '../utils/semesters.ts'
import Modal from './Modal.tsx'
import SectionPicker from './SectionPicker.tsx'

type Props = { semester: Semester; onParsed: (drafts: Draft[]) => void; onClose: () => void }
type Status = { state: 'parsing' } | { state: 'done'; draft: Draft } | { state: 'error'; message: string }

const PARALLEL = 3 // files sent to the server at the same time
const MAX_BYTES = 5 * 1024 * 1024
const formatWait = (s: number) => s > 5400 ? `${Math.ceil(s / 3600)} h` : s > 90 ? `${Math.ceil(s / 60)} min` : `${s}s`
const without = <T,>(record: Record<string, T>, key: string) => Object.fromEntries(Object.entries(record).filter(([k]) => k !== key))

export default function CourseUpload({ semester, onParsed, onClose }: Props) {
  const [files, setFiles] = useState<File[]>([])
  const [statuses, setStatuses] = useState<Record<string, Status>>({})
  const [countdowns, setCountdowns] = useState<Record<string, number>>({})
  const [isParsing, setIsParsing] = useState(false)
  const [toPick, setToPick] = useState<Draft[] | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!Object.values(countdowns).some(v => v > 0)) return
    const id = setTimeout(() => setCountdowns(prev => Object.fromEntries(Object.entries(prev).map(([k, v]) => [k, Math.max(0, v - 1)]))), 1000)
    return () => clearTimeout(id)
  }, [countdowns])

  const addFiles = (incoming: FileList | null) => {
    const pdfs = [...incoming ?? []].filter(f => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'))
    setFiles(prev => [...prev, ...pdfs.filter(f => !prev.some(p => p.name === f.name))])
  }

  const finish = (drafts: Draft[]) => drafts.some(d => typesToChoose(d.data).length) ? setToPick(drafts) : onParsed(drafts)

  async function parseFile(file: File): Promise<Draft | undefined> {
    const setStatus = (status: Status) => setStatuses(prev => ({ ...prev, [file.name]: status }))
    setStatus({ state: 'parsing' })
    setCountdowns(prev => without(prev, file.name))
    try {
      if (file.size > MAX_BYTES) throw new Error('That file is over 5 MB.')
      const parsed = isDevMode() ? sampleCourse(semester) : await api.parse(file)
      const { semester: found } = parsed.data
      if (found && found !== labelOf(semester)) throw new Error(`This outline is for ${found}, but you're in ${labelOf(semester)}.`)
      const draft = { ...parsed, data: withItems({ ...parsed.data, semester: labelOf(semester), year: semester.year }) }
      setStatus({ state: 'done', draft })
      return draft
    } catch (e) {
      setStatus({ state: 'error', message: messageOf(e) })
      const wait = e instanceof ApiError && e.retryAfterSeconds
      if (wait) setCountdowns(prev => ({ ...prev, [file.name]: wait }))
    }
  }

  async function parse(todo: File[]) {
    setIsParsing(true)
    // Files that were already read (before a retry) are kept
    const drafts = new Map(files.map(f => { const s = statuses[f.name]; return [f.name, s?.state === 'done' ? s.draft : undefined] }))
    const queue = [...todo]
    let failed = false
    await Promise.all(Array.from({ length: PARALLEL }, async () => {
      for (let file = queue.shift(); file; file = queue.shift()) {
        const draft = await parseFile(file)
        drafts.set(file.name, draft)
        if (!draft) failed = true
      }
    }))
    setIsParsing(false)
    // After a failure the student decides: retry, or go on with the files that worked
    if (!failed) finish([...drafts.values()].filter(d => d !== undefined))
  }

  const done = files.flatMap(f => { const s = statuses[f.name]; return s?.state === 'done' ? [s.draft] : [] })
  const failed = files.filter(f => statuses[f.name]?.state === 'error')
  const waiting = files.filter(f => statuses[f.name]?.state !== 'done')
  const maxCountdown = Math.max(0, ...failed.map(f => countdowns[f.name] ?? 0))

  if (toPick) {
    return (
      <Modal title="Select Your Section" onClose={onClose}>
        <SectionPicker courses={toPick} onBack={() => setToPick(null)}
          onConfirm={choices => onParsed(toPick.map((d, i) => ({ ...d, selectedSections: choices[i] })))} />
      </Modal>
    )
  }

  const main = 'flex-1 py-2.5 rounded-xl text-white text-sm font-semibold transition-colors bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed'
  return (
    <Modal title="Upload Course Outlines" onClose={onClose}>
      <div className="p-6 space-y-4">
        <div className="border-2 border-dashed border-gray-300 rounded-xl p-8 text-center hover:border-blue-400 transition-colors cursor-pointer"
          onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); addFiles(e.dataTransfer.files) }} onClick={() => inputRef.current?.click()}>
          <div className="text-3xl mb-2">📄</div>
          <p className="font-medium text-gray-700">Drop PDF outlines here</p>
          <p className="text-sm text-gray-400 mt-1">or click to browse. You can add several at once.</p>
          <input ref={inputRef} type="file" accept=".pdf,application/pdf" multiple className="hidden"
            onChange={e => { addFiles(e.target.files); e.target.value = '' }} />
        </div>

        {files.length > 0 && (
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {files.map(file => {
              const status = statuses[file.name]
              const countdown = countdowns[file.name] ?? 0
              return (
                <div key={file.name} className={`flex items-start gap-3 p-3 rounded-xl border text-sm ${
                  status?.state === 'error' ? 'border-red-200 bg-red-50' : status?.state === 'done' ? 'border-green-200 bg-green-50' : 'border-gray-200 bg-gray-50'}`}>
                  <span className="mt-0.5 flex-shrink-0">
                    {!status ? '📄' : status.state === 'done' ? '✅' : status.state === 'error' ? '❌' : <span className="inline-block animate-spin">⏳</span>}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-gray-800 truncate">{file.name}</p>
                    {status?.state === 'parsing' && <p className="text-xs text-gray-500">Reading your outline… this can take a minute</p>}
                    {status?.state === 'done' && <p className="text-xs text-green-600">Done</p>}
                    {status?.state === 'error' && <p className="text-xs text-red-600">{status.message}{countdown > 0 && ` Try again in ${formatWait(countdown)}.`}</p>}
                  </div>
                  {status?.state !== 'parsing' && status?.state !== 'done' && !isParsing && (
                    <button onClick={() => { setFiles(prev => prev.filter(f => f !== file)); setStatuses(prev => without(prev, file.name)); setCountdowns(prev => without(prev, file.name)) }}
                      aria-label={`Remove ${file.name}`} className="text-gray-400 hover:text-red-500 flex-shrink-0">✕</button>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {isDevMode() && (
        <div className="px-6 pb-3">
          <button onClick={() => finish([sampleCourse(semester)])} className="w-full py-2 rounded-xl border-2 border-dashed border-orange-300 text-orange-600 text-sm font-medium hover:bg-orange-50 transition-colors">
            Load sample course (dev mode)
          </button>
        </div>
      )}
      <div className="flex gap-3 p-6 pt-0">
        {done.length > 0 && !isParsing
          ? <button onClick={() => finish(done)} className={main}>Continue with {done.length}</button>
          : <button onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-gray-200 text-gray-700 text-sm font-medium hover:bg-gray-50">Cancel</button>}
        {(waiting.length > 0 || !files.length) && (
          <button onClick={() => parse(waiting)} disabled={isParsing || !waiting.length || maxCountdown > 0} className={main}>
            {isParsing ? 'Reading…' : maxCountdown > 0 ? `Retry in ${formatWait(maxCountdown)}` : failed.length ? `Try ${waiting.length} again` : `Read ${waiting.length || ''} PDF${waiting.length === 1 ? '' : 's'}`}
          </button>
        )}
      </div>
    </Modal>
  )
}
