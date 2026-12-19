import type { Kind } from '../utils/course.ts'
import type { DateForm } from '../utils/schedule.ts'

type Props = { value: DateForm; onChange: (value: DateForm) => void; kind: Kind; canRepeat: boolean }

const input = 'border border-gray-300 rounded-lg px-2 py-1 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500'

/** The one date editor, used on the review screen and for items without a date */
export default function DateFields({ value, onChange, kind, canRepeat }: Props) {
  const isSession = kind === 'exam' || kind === 'quiz' || kind === 'lab'
  const suffix = value.repeat === 'once' ? '' : ' (first one)'
  const row = (label: string, date: 'open' | 'close', time: 'openTime' | 'closeTime') => (
    <div>
      <p className="text-xs text-gray-400 mb-1">{label}{suffix}</p>
      <div className="flex gap-2">
        <input type="date" aria-label={`${label} date`} value={value[date] ?? ''} onChange={e => onChange({ ...value, [date]: e.target.value || null })} className={input} />
        <input type="time" aria-label={`${label} time`} value={value[time] ?? ''} onChange={e => onChange({ ...value, [time]: e.target.value || null })} className={input} />
      </div>
    </div>
  )
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-2 items-end">
      {canRepeat && (
        <div>
          <p className="text-xs text-gray-400 mb-1">Repeats</p>
          <select aria-label="Repeats" value={value.repeat} onChange={e => onChange({ ...value, repeat: e.target.value as DateForm['repeat'] })} className={input}>
            <option value="once">Doesn't repeat</option>
            <option value="weekly">Every week</option>
            <option value="biweekly">Every 2 weeks</option>
          </select>
        </div>
      )}
      {row(isSession ? 'Starts' : 'Opens', 'open', 'openTime')}
      {row(isSession ? 'Ends or due' : 'Due', 'close', 'closeTime')}
    </div>
  )
}
