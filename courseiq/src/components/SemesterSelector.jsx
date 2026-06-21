import { useState } from 'react'
import { getSemesterDefaultSchedule } from '../utils/calendarUtils'

const SEASONS = ['Winter', 'Spring', 'Summer', 'Fall']

function getCurrentSeason() {
  const m = new Date().getMonth()
  if (m <= 3) return 'Winter'
  if (m <= 5) return 'Spring'
  if (m <= 7) return 'Summer'
  return 'Fall'
}

const DATE_FIELDS = [
  { key: 'firstDayOfClasses', label: 'First Day of Classes' },
  { key: 'lastDayOfClasses',  label: 'Last Day of Classes' },
  { key: 'startOfExams',      label: 'Start of Exams' },
  { key: 'endOfExams',        label: 'End of Exams' },
]

const BREAK_FIELDS = [
  { key: 'termBreakStart', label: 'Term Break Start' },
  { key: 'termBreakEnd',   label: 'Term Break End' },
]

export default function SemesterSelector({ onSelect, savedSchedules }) {
  const currentYear = new Date().getFullYear()
  const years = [currentYear - 1, currentYear, currentYear + 1]

  const [step, setStep] = useState(1)
  const [season, setSeason] = useState(getCurrentSeason)
  const [year, setYear] = useState(currentYear)
  const [dates, setDates] = useState(null)

  const goToStep2 = () => {
    const key   = `${season}-${year}`
    const saved = savedSchedules?.[key]
    if (saved) {
      const { firstDayOfClasses, lastDayOfClasses, startOfExams, endOfExams, termBreakStart, termBreakEnd } = saved
      setDates({ firstDayOfClasses, lastDayOfClasses, startOfExams, endOfExams, termBreakStart, termBreakEnd })
    } else {
      setDates(getSemesterDefaultSchedule(season, year))
    }
    setStep(2)
  }

  const updateDate = (field, value) => setDates(prev => ({ ...prev, [field]: value }))

  const handleConfirm = () => onSelect({ season, year, ...dates })

  if (step === 1) {
    return (
      <div className="flex flex-col items-center py-16">
        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-8 w-full max-w-md">
          <h2 className="text-xl font-bold text-gray-900 text-center mb-2">Select Your Semester</h2>
          <p className="text-sm text-gray-500 text-center mb-6">
            This helps verify that uploaded outlines belong to the right term.
          </p>

          <div className="grid grid-cols-2 gap-3 mb-4">
            {SEASONS.map(s => (
              <button
                key={s}
                onClick={() => setSeason(s)}
                className={`py-3 rounded-xl font-medium text-sm transition-all border-2 ${
                  season === s
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-gray-700 border-gray-200 hover:border-blue-300'
                }`}
              >
                {s}
              </button>
            ))}
          </div>

          <div className="flex gap-2 mb-6">
            {years.map(y => (
              <button
                key={y}
                onClick={() => setYear(y)}
                className={`flex-1 py-2.5 rounded-xl font-medium text-sm transition-all border-2 ${
                  year === y
                    ? 'bg-gray-900 text-white border-gray-900'
                    : 'bg-white text-gray-700 border-gray-200 hover:border-gray-400'
                }`}
              >
                {y}
              </button>
            ))}
          </div>

          <button
            onClick={goToStep2}
            className="w-full bg-blue-600 text-white py-3 rounded-xl font-semibold hover:bg-blue-700 transition-colors"
          >
            Continue →
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col items-center py-16">
      <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-8 w-full max-w-md">
        <button
          onClick={() => setStep(1)}
          className="text-sm text-gray-400 hover:text-gray-700 mb-4 flex items-center gap-1"
        >
          ← Back
        </button>

        <h2 className="text-xl font-bold text-gray-900 mb-1">{season} {year} Dates</h2>
        <p className="text-sm text-gray-500 mb-3">
          Pre-filled with typical UofC dates — verify at{' '}
          <span className="font-medium text-blue-600">ucalgary.ca → Registrar → Academic Schedule</span>.
        </p>

        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 mb-5 text-xs text-amber-700">
          UofC shifts these dates slightly each year. For accurate weekly deadline computation,
          enter the exact dates from the official academic calendar.
        </div>

        <div className="space-y-3 mb-6">
          {DATE_FIELDS.map(({ key, label }) => (
            <div key={key}>
              <label className="block text-xs font-medium text-gray-500 mb-1">{label}</label>
              <input
                type="date"
                value={dates?.[key] || ''}
                onChange={e => updateDate(key, e.target.value)}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          ))}

          {(season === 'Fall' || season === 'Winter') && (
            <div className="border-t border-gray-100 pt-4 mt-1">
              <p className="text-xs font-semibold text-gray-600 mb-1">Term Break</p>
              <p className="text-xs text-gray-400 mb-3">
                The reading week / fall break. Labs and weekly assessments that fall inside
                this range are automatically skipped and rescheduled.
                Find the exact dates at{' '}
                <span className="font-medium text-blue-600">ucalgary.ca → Registrar → Academic Schedule</span>.
              </p>
              {BREAK_FIELDS.map(({ key, label }) => (
                <div key={key} className="mb-3">
                  <label className="block text-xs font-medium text-gray-500 mb-1">{label}</label>
                  <input
                    type="date"
                    value={dates?.[key] || ''}
                    onChange={e => updateDate(key, e.target.value)}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        <button
          onClick={handleConfirm}
          className="w-full bg-blue-600 text-white py-3 rounded-xl font-semibold hover:bg-blue-700 transition-colors"
        >
          Start with {season} {year}
        </button>
      </div>
    </div>
  )
}
