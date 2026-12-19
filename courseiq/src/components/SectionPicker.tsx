import { useState } from 'react'
import type { Course, Section, SectionType, SelectedSections } from '../types.ts'
import { SECTION_NAMES, SECTION_TYPES, sectionOf, typesToChoose } from '../utils/course.ts'

type Props = {
  courses: { data: Course; selectedSections: SelectedSections }[]
  onConfirm: (selections: SelectedSections[]) => void // one per course, in the same order
  onBack: () => void
}

const times = (s: Section) => [s.meeting_days.join(', '), s.meeting_time].filter(Boolean).join(' · ')

export default function SectionPicker({ courses, onConfirm, onBack }: Props) {
  const [choices, setChoices] = useState(() => courses.map(c => c.selectedSections))
  const allChosen = courses.every((c, i) => typesToChoose(c.data).every(type => sectionOf({ data: c.data, selectedSections: choices[i] }, type)))
  const pick = (course: number, type: SectionType, id: string) =>
    setChoices(list => list.map((c, i) => i === course ? { ...c, [type]: id } : c))

  return (
    <div className="p-6 space-y-6">
      <p className="text-sm text-gray-500">Some dates and times depend on your section. Pick yours in each group.</p>

      {courses.map(({ data }, i) => typesToChoose(data).length > 0 && (
        <div key={i} className="space-y-4">
          <p className="text-sm font-semibold text-gray-700 border-b border-gray-100 pb-2">{data.course_code} — {data.course_name}</p>
          {SECTION_TYPES.filter(type => data.sections[type].length > 0).map(type => {
            const sections = data.sections[type]
            return (
              <fieldset key={type}>
                <legend className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">{SECTION_NAMES[type]}</legend>
                <div className="space-y-2">
                  {sections.map(s => {
                    const only = sections.length === 1
                    const selected = only || choices[i][type] === s.section_id
                    return (
                      <label key={s.section_id} className={`flex items-start gap-3 rounded-xl border p-3 transition-all ${
                        only ? 'border-gray-200 bg-gray-50' : selected ? 'border-blue-400 bg-blue-50 cursor-pointer' : 'border-gray-200 hover:border-gray-300 cursor-pointer'}`}>
                        <input type="radio" name={`${i}-${type}`} value={s.section_id} checked={selected} disabled={only}
                          onChange={() => pick(i, type, s.section_id)} className="mt-0.5" />
                        <span>
                          <span className="block text-sm font-semibold text-gray-800">{s.section_id}</span>
                          <span className="block text-xs text-gray-500">{times(s)}{only && ' (the only one)'}</span>
                        </span>
                      </label>
                    )
                  })}
                </div>
              </fieldset>
            )
          })}
        </div>
      ))}

      <div className="flex gap-3 pt-2">
        <button onClick={onBack} className="flex-1 py-2.5 rounded-xl border border-gray-200 text-gray-700 text-sm font-medium hover:bg-gray-50">Back</button>
        <button onClick={() => onConfirm(choices)} disabled={!allChosen}
          className="flex-1 py-2.5 rounded-xl text-sm font-semibold transition-colors bg-blue-600 text-white hover:bg-blue-700 disabled:bg-gray-200 disabled:text-gray-400 disabled:cursor-not-allowed">
          Confirm Sections
        </button>
      </div>
    </div>
  )
}
