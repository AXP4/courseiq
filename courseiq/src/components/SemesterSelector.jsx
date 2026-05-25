import { useState } from 'react'

const SEASONS = ['Winter', 'Spring', 'Summer', 'Fall']

export default function SemesterSelector({ onSelect }) {
  const currentYear = new Date().getFullYear()
  const years = [currentYear - 1, currentYear, currentYear + 1]

  const [season, setSeason] = useState('Winter')
  const [year, setYear] = useState(currentYear)

  return (
    <div className="flex flex-col items-center py-16">
      <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-8 w-full max-w-md">
        <h2 className="text-xl font-bold text-gray-900 text-center mb-2">
          Select Your Semester
        </h2>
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
          onClick={() => onSelect({ season, year })}
          className="w-full bg-blue-600 text-white py-3 rounded-xl font-semibold hover:bg-blue-700 transition-colors"
        >
          Start with {season} {year}
        </button>
      </div>
    </div>
  )
}
