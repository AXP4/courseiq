import { useState, useRef, useEffect } from 'react'
import { parseCourseOutline, semesterMatches } from '../utils/groq'
import { pdfToText } from '../utils/pdfExtract'

function parseRetryAfter(message) {
  const m = message?.match(/(?:retry|try again) in (\d+(?:\.\d+)?)s/i)
  return m ? Math.ceil(parseFloat(m[1])) : null
}

export default function CourseUpload({ apiKey, semester, onParsed, onClose }) {
  const [files, setFiles] = useState([])
  const [statuses, setStatuses] = useState({})
  const [isParsing, setIsParsing] = useState(false)
  const [countdowns, setCountdowns] = useState({})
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
    setFiles(prev => {
      const names = new Set(prev.map(f => f.name))
      return [...prev, ...pdfs.filter(f => !names.has(f.name))]
    })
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

  const runParsing = async (toProcess) => {
    if (toProcess.length === 0 || isParsing) return
    setIsParsing(true)
    const results = []

    for (const file of toProcess) {
      setStatuses(prev => ({ ...prev, [file.name]: { state: 'parsing' } }))
      setCountdowns(prev => { const next = { ...prev }; delete next[file.name]; return next })
      try {
        const text = await pdfToText(file)
        const parsed = await parseCourseOutline(text, apiKey)

        if (!semesterMatches(parsed, semester)) {
          const msg = `Outline is for ${parsed.semester} ${parsed.year}, but your selected semester is ${semester.season} ${semester.year}.`
          setStatuses(prev => ({ ...prev, [file.name]: { state: 'error', message: msg } }))
          continue
        }

        setStatuses(prev => ({ ...prev, [file.name]: { state: 'done' } }))
        results.push(parsed)
      } catch (err) {
        const retryAfter = parseRetryAfter(err.message)
        setStatuses(prev => ({ ...prev, [file.name]: { state: 'error', message: err.message } }))
        if (retryAfter) setCountdowns(prev => ({ ...prev, [file.name]: retryAfter }))
      }
    }

    setIsParsing(false)
    if (results.length > 0) onParsed(results)
  }

  const startParsing = () => runParsing(files.filter(f => statuses[f.name]?.state !== 'done'))
  const retryFailed = () => runParsing(files.filter(f => statuses[f.name]?.state === 'error'))

  const pendingCount = files.filter(f => statuses[f.name]?.state !== 'done').length
  const allDone = files.length > 0 && files.every(f => statuses[f.name]?.state === 'done')
  const errorFiles = files.filter(f => statuses[f.name]?.state === 'error')
  const hasErrors = errorFiles.length > 0
  const maxCountdown = Math.max(0, ...errorFiles.map(f => countdowns[f.name] ?? 0))
  const canParse = pendingCount > 0 && !isParsing && !allDone
  const canRetry = hasErrors && !isParsing && maxCountdown === 0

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
                      {status?.state === 'parsing' && <span className="inline-block animate-spin">⏳</span>}
                      {status?.state === 'done' && '✅'}
                      {status?.state === 'error' && '❌'}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-gray-800 truncate">{file.name}</p>
                      {status?.state === 'parsing' && (
                        <p className="text-xs text-gray-500">Parsing with Groq...</p>
                      )}
                      {status?.state === 'done' && (
                        <p className="text-xs text-green-600">Parsed successfully</p>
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
              Gemini quota exceeded. Retry button unlocks in {maxCountdown}s.
            </p>
          )}
          {hasErrors && maxCountdown === 0 && (
            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              Some files had errors. Successful ones will still proceed to confirmation.
            </p>
          )}
        </div>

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
              {maxCountdown > 0 ? `Retry in ${maxCountdown}s` : `Retry ${errorFiles.length} failed`}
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
              {isParsing ? 'Parsing…' : `Parse ${pendingCount} PDF${pendingCount !== 1 ? 's' : ''}`}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
