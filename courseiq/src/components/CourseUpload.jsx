import { useState, useRef, useEffect } from 'react'
import { parseCourseOutline, semesterMatches, validateSemesterLabel, isDevMode, fileToBase64 } from '../utils/gemini'
import { MOCK_COURSE } from '../utils/mockData'
// preExtract.js, conflictResolution.js, pdfExtract.js — retired; Gemini handles extraction directly


const CACHE_NS = 'courseiq_parse_cache__'
const setCache  = (name, course) => { try { sessionStorage.setItem(CACHE_NS + name, JSON.stringify({ course })) } catch {} }
const readCache = name => {
  try {
    const raw = JSON.parse(sessionStorage.getItem(CACHE_NS + name))
    if (!raw) return null
    // Handles new format { course } and legacy formats { _crossChecked, course } or bare course
    return { course: raw.course ?? raw }
  } catch { return null }
}

function parseRetryAfter(err) {
  // Gemini attaches retryAfter (seconds) directly on the error object
  if (err?.retryAfter) return err.retryAfter
  // Fallback: parse "retry in Xs" from the message string (legacy / other providers)
  const m = err?.message?.match(/(?:retry|try again) in (\d+(?:\.\d+)?)s/i)
  return m ? Math.ceil(parseFloat(m[1])) : null
}

function needsSectionPick(course) {
  return Array.isArray(course.sections) && course.sections.length > 1
}

function getSectionGroupType(sec) {
  // Explicit sectionType from the parser takes priority — handles cases where the
  // PDF calls a T-prefix section a "Lab" while UofC codes it as T01/T02.
  const explicit = (sec.sectionType || '').trim().toLowerCase()
  if (explicit === 'lab' || explicit === 'laboratory') return 'Lab'
  if (explicit === 'lecture') return 'Lecture'
  if (explicit === 'tutorial') return 'Tutorial'
  if (explicit === 'seminar') return 'Seminar'
  // Fall back to section-code prefix detection
  const code = (sec.section || '').toUpperCase()
  if (code.startsWith('LEC') || (code.startsWith('L') && /^L\d/.test(code))) return 'Lecture'
  if (code.startsWith('LAB') || (code.startsWith('B') && /^B\d/.test(code))) return 'Lab'
  if (code.startsWith('TUT') || (code.startsWith('T') && /^T\d/.test(code))) return 'Tutorial'
  if (code.startsWith('SEM')) return 'Seminar'
  return 'Section'
}

function groupSectionsByType(sections) {
  const order = ['Lecture', 'Lab', 'Tutorial', 'Seminar', 'Section']
  const map = {}
  sections.forEach(sec => {
    const type = getSectionGroupType(sec)
    if (!map[type]) map[type] = []
    // Deduplicate: skip if an entry with the same section code already exists.
    // This prevents duplicate rows when Gemini creates one entry per instructor
    // for the same section code (e.g. two "LEC 01" rows for co-instructors).
    if (!map[type].some(s => s.section === sec.section)) map[type].push(sec)
  })
  return order.filter(t => map[t]).map(t => ({ type: t, sections: map[t] }))
}

export function SectionPicker({ courses, onConfirm, onBack }) {
  const coursesNeedingSection = courses.filter(needsSectionPick)

  // choices[courseCode][groupType] = selected section code (or auto-filled if only one)
  // Pre-populate from course.selectedSections if the user is re-selecting
  const [choices, setChoices] = useState(() => {
    const state = {}
    coursesNeedingSection.forEach(course => {
      state[course.courseCode] = {}
      groupSectionsByType(course.sections).forEach(({ type, sections }) => {
        const existing = course.selectedSections?.[type]?.section
        state[course.courseCode][type] = sections.length === 1
          ? sections[0].section
          : (existing || null)
      })
    })
    return state
  })

  const allSelected = coursesNeedingSection.every(course =>
    groupSectionsByType(course.sections).every(({ type, sections }) =>
      sections.length === 1 || choices[course.courseCode]?.[type] != null
    )
  )

  const pick = (courseCode, groupType, sectionCode) =>
    setChoices(prev => ({
      ...prev,
      [courseCode]: { ...prev[courseCode], [groupType]: sectionCode },
    }))

  const handleConfirm = () => {
    const result = courses.map(c => {
      if (!needsSectionPick(c)) return c
      const selectedSections = {}
      groupSectionsByType(c.sections).forEach(({ type, sections }) => {
        const code = sections.length === 1 ? sections[0].section : choices[c.courseCode]?.[type]
        // Store full section object so resolveAssessmentDates can read meetingDays
        selectedSections[type] = sections.find(s => s.section === code) || null
      })
      return { ...c, selectedSections }
    })
    onConfirm(result)
  }

  return (
    <div className="p-6 space-y-6">
      <div>
        <h3 className="font-semibold text-gray-900 mb-1">Select Your Section</h3>
        <p className="text-sm text-gray-500">
          Some assessments have dates that vary by section. Choose your section for each group below.
        </p>
      </div>

      {coursesNeedingSection.map(course => (
        <div key={course.courseCode} className="space-y-4">
          <p className="text-sm font-semibold text-gray-700 border-b border-gray-100 pb-2">
            {course.courseCode} — {course.courseName}
          </p>

          {groupSectionsByType(course.sections).map(({ type, sections }) => (
            <div key={type}>
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">{type}</p>

              {sections.length === 1 ? (
                <div className="flex items-center gap-3 rounded-xl border border-gray-200 bg-gray-50 p-3">
                  <div className="w-4 h-4 rounded-full border-2 border-gray-300 bg-gray-300 flex-shrink-0" />
                  <div>
                    <p className="text-sm font-semibold text-gray-500">{sections[0].section}</p>
                    <p className="text-xs text-gray-400">
                      {[sections[0].meetingDays?.join(', '), sections[0].meetingTime].filter(Boolean).join(' · ')}{' '}
                      — auto-selected (only section)
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  {sections.map(sec => {
                    const isSelected = choices[course.courseCode]?.[type] === sec.section
                    return (
                      <label
                        key={sec.section}
                        className={`flex items-start gap-3 rounded-xl border p-3 cursor-pointer transition-all ${
                          isSelected
                            ? 'border-blue-400 bg-blue-50'
                            : 'border-gray-200 hover:border-gray-300'
                        }`}
                      >
                        <input
                          type="radio"
                          name={`${course.courseCode}__${type}`}
                          value={sec.section}
                          checked={isSelected}
                          onChange={() => pick(course.courseCode, type, sec.section)}
                          className="mt-0.5"
                        />
                        <div>
                          <p className="text-sm font-semibold text-gray-800">{sec.section}</p>
                          {(sec.meetingDays?.length > 0 || sec.meetingTime) && (
                            <p className="text-xs text-gray-500">
                              {[sec.meetingDays?.join(', '), sec.meetingTime].filter(Boolean).join(' · ')}
                            </p>
                          )}
                        </div>
                      </label>
                    )
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
      ))}

      <div className="flex gap-3 pt-2">
        <button
          onClick={onBack}
          className="flex-1 py-2.5 rounded-xl border border-gray-200 text-gray-700 text-sm font-medium hover:bg-gray-50"
        >
          Back
        </button>
        <button
          onClick={allSelected ? handleConfirm : undefined}
          disabled={!allSelected}
          className={`flex-1 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
            allSelected
              ? 'bg-blue-600 text-white hover:bg-blue-700'
              : 'bg-gray-200 text-gray-400 cursor-not-allowed'
          }`}
        >
          Confirm Sections
        </button>
      </div>
    </div>
  )
}

export default function CourseUpload({ apiKey, semester, onParsed, onClose }) {
  const [files, setFiles] = useState([])
  const [statuses, setStatuses] = useState({})
  const [isParsing, setIsParsing] = useState(false)
  const [countdowns, setCountdowns] = useState({})
  const [sectionPickStep, setSectionPickStep] = useState(false)
  const [pendingResults, setPendingResults] = useState([])
  const inputRef = useRef()

  useEffect(() => {
    if (!Object.values(countdowns).some(v => v > 0)) return
    const id = setInterval(() => {
      setCountdowns(prev => {
        const next = {}
        for (const [k, v] of Object.entries(prev)) next[k] = Math.max(0, v - 1)
        return next
      })
    }, 1000)
    return () => clearInterval(id)
  }, [countdowns])

  const handleFiles = (incoming) => {
    const pdfs = Array.from(incoming).filter(f => f.type === 'application/pdf' || f.name.endsWith('.pdf'))
    if (pdfs.length === 0) return
    const newStatuses = {}
    setFiles(prev => {
      const names = new Set(prev.map(f => f.name))
      const fresh = pdfs.filter(f => !names.has(f.name))
      fresh.forEach(f => {
        const cached = readCache(f.name)
        if (cached) newStatuses[f.name] = { state: 'cached', result: cached.course }
      })
      return [...prev, ...fresh]
    })
    if (Object.keys(newStatuses).length > 0)
      setStatuses(prev => ({ ...prev, ...newStatuses }))
  }

  const handleDrop = (e) => {
    e.preventDefault()
    handleFiles(e.dataTransfer.files)
  }

  const removeFile = (name) => {
    setFiles(prev => prev.filter(f => f.name !== name))
    setStatuses(prev => { const next = { ...prev }; delete next[name]; return next })
    setCountdowns(prev => { const next = { ...prev }; delete next[name]; return next })
  }

  const finalizeEntries = (entries) => {
    entries.forEach(({ course, fileName, fromCache }) => {
      if (!fromCache) setCache(fileName, course)
    })
    const courses = entries.map(e => e.course)
    if (courses.some(needsSectionPick)) {
      setPendingResults(courses)
      setSectionPickStep(true)
    } else {
      onParsed(courses)
    }
  }

  const runParsing = async (toProcess) => {
    if (toProcess.length === 0 || isParsing) return
    setIsParsing(true)
    const entries = []

    for (const file of toProcess) {
      const existingStatus = statuses[file.name]
      if (existingStatus?.state === 'cached') {
        entries.push({ course: existingStatus.result, fileName: file.name, fromCache: true })
        setStatuses(prev => ({ ...prev, [file.name]: { state: 'done', fromCache: true } }))
        continue
      }

      setStatuses(prev => ({ ...prev, [file.name]: { state: 'parsing' } }))
      setCountdowns(prev => { const next = { ...prev }; delete next[file.name]; return next })
      try {
        const pdfBase64 = await fileToBase64(file)
        const rawParsed = await parseCourseOutline(pdfBase64, apiKey)
        const parsed = validateSemesterLabel(rawParsed)
        console.log('[CourseIQ] Parsed:', parsed.courseCode, '| sections:', parsed.sections, '| needsPick:', needsSectionPick(parsed))

        if (parsed._mislabeled) {
          console.warn(
            `[CourseIQ] Mislabeled outline detected in "${file.name}": ` +
            `label said "${parsed._originalSemesterLabel}" but dates point to "${parsed.semester}". Using date-derived semester.`
          )
        }

        if (!semesterMatches(parsed, semester)) {
          const msg = `Outline is for ${parsed.semester} ${parsed.year}, but your selected semester is ${semester.season} ${semester.year}.`
          setStatuses(prev => ({ ...prev, [file.name]: { state: 'error', message: msg } }))
          continue
        }

        const warning = parsed._mislabeled
          ? `Note: outline was labeled "${parsed._originalSemesterLabel}" but dates indicate ${parsed.semester} — label corrected.`
          : null

        setStatuses(prev => ({ ...prev, [file.name]: { state: 'done', warning } }))
        entries.push({ course: parsed, fileName: file.name, fromCache: false })
      } catch (err) {
        const retryAfter = parseRetryAfter(err)
        setStatuses(prev => ({ ...prev, [file.name]: { state: 'error', message: err.message } }))
        if (retryAfter) setCountdowns(prev => ({ ...prev, [file.name]: retryAfter }))
      }
    }

    setIsParsing(false)
    if (entries.length === 0) return
    finalizeEntries(entries)
  }

  const startParsing = () => runParsing(files.filter(f => statuses[f.name]?.state !== 'done'))
  const retryFailed = () => runParsing(files.filter(f => statuses[f.name]?.state === 'error'))

  // cached files count as "ready" — they'll be consumed without an API call
  const pendingCount = files.filter(f => {
    const s = statuses[f.name]?.state
    return s !== 'done' && s !== 'cached'
  }).length
  const readyCount = files.filter(f => {
    const s = statuses[f.name]?.state
    return s === 'cached' || s === 'done'
  }).length
  const allDone = files.length > 0 && files.every(f => statuses[f.name]?.state === 'done')
  const hasCached = files.some(f => statuses[f.name]?.state === 'cached')
  const errorFiles = files.filter(f => statuses[f.name]?.state === 'error')
  const hasErrors = errorFiles.length > 0
  const maxCountdown = Math.max(0, ...errorFiles.map(f => countdowns[f.name] ?? 0))
  const canParse = (pendingCount > 0 || hasCached) && !isParsing && !allDone
  const canRetry = hasErrors && !isParsing && maxCountdown === 0

  if (sectionPickStep) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
          <div className="flex items-center justify-between p-6 border-b border-gray-100">
            <h2 className="text-lg font-bold text-gray-900">Section Selection</h2>
            <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl leading-none">✕</button>
          </div>
          <SectionPicker
            courses={pendingResults}
            onConfirm={(resolved) => { onParsed(resolved) }}
            onBack={() => setSectionPickStep(false)}
          />
        </div>
      </div>
    )
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-lg"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-6 border-b border-gray-100">
          <h2 className="text-lg font-bold text-gray-900">Upload Course Outlines</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl leading-none">✕</button>
        </div>

        <div className="p-6 space-y-4">
          <div
            className="border-2 border-dashed border-gray-300 rounded-xl p-8 text-center hover:border-blue-400 transition-colors cursor-pointer"
            onDragOver={e => e.preventDefault()}
            onDrop={handleDrop}
            onClick={() => inputRef.current?.click()}
          >
            <div className="text-3xl mb-2">📄</div>
            <p className="font-medium text-gray-700">Drop PDF outlines here</p>
            <p className="text-sm text-gray-400 mt-1">or click to browse — multiple files supported</p>
            <input
              ref={inputRef}
              type="file"
              accept=".pdf,application/pdf"
              multiple
              className="hidden"
              onChange={e => handleFiles(e.target.files)}
            />
          </div>

          {files.length > 0 && (
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {files.map(file => {
                const status = statuses[file.name]
                const countdown = countdowns[file.name] ?? 0
                return (
                  <div
                    key={file.name}
                    className={`flex items-start gap-3 p-3 rounded-xl border text-sm ${
                      status?.state === 'error'
                        ? 'border-red-200 bg-red-50'
                        : status?.state === 'done'
                        ? 'border-green-200 bg-green-50'
                        : 'border-gray-200 bg-gray-50'
                    }`}
                  >
                    <span className="mt-0.5 flex-shrink-0">
                      {!status && '📄'}
                      {status?.state === 'cached'  && '💾'}
                      {status?.state === 'parsing' && <span className="inline-block animate-spin">⏳</span>}
                      {status?.state === 'done'    && '✅'}
                      {status?.state === 'error'   && '❌'}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-gray-800 truncate">{file.name}</p>
                      {status?.state === 'cached' && (
                        <div className="flex items-center gap-2">
                          <p className="text-xs text-blue-600">Cached result available</p>
                          <button
                            onClick={() => setStatuses(prev => { const n = { ...prev }; delete n[file.name]; return n })}
                            className="text-xs text-gray-400 hover:text-gray-600 underline"
                          >
                            Re-parse
                          </button>
                        </div>
                      )}
                      {status?.state === 'parsing' && (
                        <p className="text-xs text-gray-500">{isDevMode() ? 'Loading mock data…' : 'Parsing with Gemini…'}</p>
                      )}
                      {status?.state === 'done' && !status.warning && (
                        <p className="text-xs text-green-600">{status.fromCache ? 'Loaded from cache' : 'Parsed successfully'}</p>
                      )}
                      {status?.state === 'done' && status.warning && (
                        <p className="text-xs text-amber-600">{status.warning}</p>
                      )}
                      {status?.state === 'error' && countdown > 0 && (
                        <p className="text-xs text-amber-600 font-medium">
                          Quota limit — retry in {countdown}s
                        </p>
                      )}
                      {status?.state === 'error' && countdown === 0 && (
                        <p className="text-xs text-red-600">{status.message}</p>
                      )}
                    </div>
                    {!status && (
                      <button
                        onClick={() => removeFile(file.name)}
                        className="text-gray-400 hover:text-red-500 flex-shrink-0"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          )}

          {hasErrors && maxCountdown > 0 && (
            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              Gemini rate limit hit. Retry button unlocks in {maxCountdown}s.
            </p>
          )}
          {hasErrors && maxCountdown === 0 && (
            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              Some files had errors. Successful ones will still proceed to confirmation.
            </p>
          )}
        </div>

        {isDevMode() && (
          <div className="px-6 pb-3">
            <button
              onClick={() => onParsed([structuredClone(MOCK_COURSE)])}
              className="w-full py-2 rounded-xl border-2 border-dashed border-orange-300 text-orange-600 text-sm font-medium hover:bg-orange-50 transition-colors"
            >
              Load test course (dev mode)
            </button>
          </div>
        )}
        <div className="flex gap-3 p-6 pt-0">
          <button
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl border border-gray-200 text-gray-700 text-sm font-medium hover:bg-gray-50"
          >
            Cancel
          </button>
          {hasErrors && !allDone ? (
            <button
              onClick={canRetry ? retryFailed : undefined}
              disabled={!canRetry}
              className={`flex-1 py-2.5 rounded-xl text-white text-sm font-semibold transition-colors ${
                canRetry
                  ? 'bg-blue-600 hover:bg-blue-700'
                  : 'bg-gray-300 cursor-not-allowed'
              }`}
            >
              {maxCountdown > 0 ? `Retry in ${maxCountdown}s` : `Retry ${errorFiles.length} failed upload${errorFiles.length !== 1 ? 's' : ''}`}
            </button>
          ) : (
            <button
              onClick={startParsing}
              disabled={!canParse}
              className={`flex-1 py-2.5 rounded-xl text-white text-sm font-semibold transition-colors ${
                canParse
                  ? 'bg-blue-600 hover:bg-blue-700'
                  : 'bg-gray-300 cursor-not-allowed'
              }`}
            >
              {isParsing
                ? 'Parsing…'
                : hasCached && pendingCount === 0
                  ? `Use ${readyCount} cached result${readyCount !== 1 ? 's' : ''}`
                  : `Parse ${pendingCount} PDF${pendingCount !== 1 ? 's' : ''}`}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
