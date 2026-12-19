import { useState } from 'react'

function Field({ label, value, onChange, type = 'text', small }) {
  return (
    <div>
      <label className="block text-xs font-medium text-gray-500 mb-0.5">{label}</label>
      <input
        type={type}
        value={value ?? ''}
        onChange={e => onChange(type === 'number' ? Number(e.target.value) : e.target.value)}
        className={`w-full border border-gray-200 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-blue-500 ${small ? 'text-xs' : 'text-sm'}`}
      />
    </div>
  )
}

function CourseForm({ data, onChange }) {
  const update = (path, val) => {
    const parts = path.split('.')
    const next = JSON.parse(JSON.stringify(data))
    let obj = next
    for (let i = 0; i < parts.length - 1; i++) obj = obj[parts[i]]
    obj[parts[parts.length - 1]] = val
    onChange(next)
  }

  const updateList = (key, idx, field, val) => {
    const next = JSON.parse(JSON.stringify(data))
    next[key][idx][field] = val
    onChange(next)
  }

  const addItem = (key, template) => {
    const next = JSON.parse(JSON.stringify(data))
    next[key] = [...(next[key] || []), template]
    onChange(next)
  }

  const removeItem = (key, idx) => {
    const next = JSON.parse(JSON.stringify(data))
    next[key].splice(idx, 1)
    onChange(next)
  }

  return (
    <div className="space-y-6">
      {/* Basic info */}
      <section>
        <h3 className="font-semibold text-gray-700 mb-3 text-sm">Course Info</h3>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Course Name" value={data.courseName} onChange={v => update('courseName', v)} />
          <Field label="Course Code" value={data.courseCode} onChange={v => update('courseCode', v)} />
          <Field label="Semester" value={data.semester} onChange={v => update('semester', v)} />
          <Field label="Year" value={data.year} onChange={v => update('year', Number(v))} type="number" />
          <Field label="Start Date" value={data.startDate} onChange={v => update('startDate', v)} />
          <Field label="End Date" value={data.endDate} onChange={v => update('endDate', v)} />
        </div>
      </section>

      {/* Instructor (edits sections[0].instructor) */}
      <section>
        <h3 className="font-semibold text-gray-700 mb-3 text-sm">
          Instructor
          {(data.sections?.length > 1) && (
            <span className="ml-2 text-xs font-normal text-amber-600">
              (editing primary section — {data.sections[0].section || 'ALL'})
            </span>
          )}
        </h3>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Name"
            value={data.sections?.[0]?.instructor?.name ?? data.instructor?.name}
            onChange={v => update('sections.0.instructor.name', v)} />
          <Field label="Email"
            value={data.sections?.[0]?.instructor?.email ?? data.instructor?.email}
            onChange={v => update('sections.0.instructor.email', v)} />
          <Field label="Office"
            value={data.sections?.[0]?.instructor?.office ?? data.instructor?.office}
            onChange={v => update('sections.0.instructor.office', v)} />
          <Field label="Office Hours"
            value={data.sections?.[0]?.instructor?.officeHours ?? data.instructor?.officeHours}
            onChange={v => update('sections.0.instructor.officeHours', v)} />
        </div>
      </section>

      {/* TAs */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-semibold text-gray-700 text-sm">Teaching Assistants</h3>
          <button
            onClick={() => addItem('teachingAssistants', { name: '', email: '' })}
            className="text-xs text-blue-600 hover:text-blue-800"
          >
            + Add TA
          </button>
        </div>
        {(data.teachingAssistants || []).length === 0 && (
          <p className="text-xs text-gray-400">No TAs.</p>
        )}
        {(data.teachingAssistants || []).map((ta, i) => (
          <div key={i} className="flex gap-2 items-center mb-2">
            <input
              value={ta.name}
              onChange={e => updateList('teachingAssistants', i, 'name', e.target.value)}
              placeholder="Name"
              className="flex-1 border border-gray-200 rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <input
              value={ta.email}
              onChange={e => updateList('teachingAssistants', i, 'email', e.target.value)}
              placeholder="Email"
              className="flex-1 border border-gray-200 rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button onClick={() => removeItem('teachingAssistants', i)} className="text-red-400 hover:text-red-600 text-sm flex-shrink-0">✕</button>
          </div>
        ))}
      </section>

      {data.parseWarnings?.length > 0 && (
        <section className="bg-amber-50 border border-amber-200 rounded-xl p-4">
          <h3 className="font-semibold text-amber-900 text-sm mb-1">Please double-check</h3>
          <ul className="list-disc pl-5 space-y-1 text-xs text-amber-900">
            {data.parseWarnings.map((w, i) => <li key={i}>{w}</li>)}
          </ul>
        </section>
      )}

      {/* Grading Components */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-semibold text-gray-700 text-sm">Grading Components</h3>
          <button
            onClick={() => addItem('gradingComponents', { name: '', weight: 0, dropLowest: false, totalCount: 1, countedCount: 1, mandatoryMinimum: null, mandatoryMinimumNote: '' })}
            className="text-xs text-blue-600 hover:text-blue-800"
          >
            + Add
          </button>
        </div>
        <div className="space-y-3">
          {(data.gradingComponents || []).map((comp, i) => (
            <div key={i} className="border border-gray-200 rounded-xl p-3 bg-gray-50">
              <div className="flex gap-2 flex-wrap mb-2">
                <input
                  value={comp.name}
                  onChange={e => updateList('gradingComponents', i, 'name', e.target.value)}
                  placeholder="Name"
                  className="flex-1 min-w-28 border border-gray-200 rounded-lg px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <input
                  type="number"
                  value={comp.weight}
                  onChange={e => updateList('gradingComponents', i, 'weight', Number(e.target.value))}
                  placeholder="Weight %"
                  className="w-20 border border-gray-200 rounded-lg px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button onClick={() => removeItem('gradingComponents', i)} className="text-red-400 hover:text-red-600 text-sm">✕</button>
              </div>
              <div className="flex gap-4 flex-wrap text-xs">
                <label className="flex items-center gap-1 text-gray-600">
                  <input type="checkbox" checked={!!comp.dropLowest} onChange={e => updateList('gradingComponents', i, 'dropLowest', e.target.checked)} />
                  Drop lowest
                </label>
                <label className="flex items-center gap-1 text-gray-600">
                  Total:
                  <input type="number" value={comp.totalCount || 1} onChange={e => updateList('gradingComponents', i, 'totalCount', Number(e.target.value))} className="w-12 border border-gray-200 rounded px-1 py-0.5 text-xs" />
                </label>
                <label className="flex items-center gap-1 text-gray-600">
                  Counted:
                  <input type="number" value={comp.countedCount || 1} onChange={e => updateList('gradingComponents', i, 'countedCount', Number(e.target.value))} className="w-12 border border-gray-200 rounded px-1 py-0.5 text-xs" />
                </label>
                <label className="flex items-center gap-1 text-gray-600">
                  Min %:
                  <input type="number" value={comp.mandatoryMinimum ?? ''} onChange={e => updateList('gradingComponents', i, 'mandatoryMinimum', e.target.value === '' ? null : Number(e.target.value))} className="w-12 border border-gray-200 rounded px-1 py-0.5 text-xs" placeholder="—" />
                </label>
              </div>
            </div>
          ))}
        </div>
        <p className="text-xs text-gray-400 mt-2">
          Total weight: {(data.gradingComponents || []).reduce((s, c) => s + (c.weight || 0), 0)}%
        </p>
      </section>

      {/* Assessments */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-semibold text-gray-700 text-sm">
            Assessments ({(data.assessments || []).length})
          </h3>
          <button
            onClick={() => addItem('assessments', {
              name: '', weight: null, type: 'assignment',
              open_date: null, open_time: null, close_date: '', close_time: null,
            })}
            className="text-xs text-blue-600 hover:text-blue-800"
          >
            + Add
          </button>
        </div>
        <div className="space-y-2 max-h-80 overflow-y-auto">
          {(data.assessments || []).map((a, i) => (
            <div key={i} className="border border-gray-200 rounded-lg p-3 bg-gray-50 space-y-2">
              <div className="flex gap-2 flex-wrap items-center">
                <input
                  value={a.name}
                  onChange={e => updateList('assessments', i, 'name', e.target.value)}
                  placeholder="Name (e.g. Quiz 1)"
                  className="flex-1 min-w-32 border border-gray-200 rounded px-2 py-1 text-xs"
                />
                <select
                  value={a.type || 'assignment'}
                  onChange={e => updateList('assessments', i, 'type', e.target.value)}
                  className="border border-gray-200 rounded px-2 py-1 text-xs bg-white"
                >
                  {['assignment','exam','quiz','lab','other'].map(t => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
                <button
                  onClick={() => removeItem('assessments', i)}
                  className="text-red-400 hover:text-red-600 text-sm flex-shrink-0"
                >✕</button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <p className="text-xs text-gray-400 mb-0.5">Open date</p>
                  <input
                    type="date"
                    value={a.open_date || ''}
                    onChange={e => updateList('assessments', i, 'open_date', e.target.value || null)}
                    className="w-full border border-gray-200 rounded px-2 py-1 text-xs"
                  />
                </div>
                <div>
                  <p className="text-xs text-gray-400 mb-0.5">Open time</p>
                  <input
                    type="time"
                    value={a.open_time || ''}
                    onChange={e => updateList('assessments', i, 'open_time', e.target.value || null)}
                    className="w-full border border-gray-200 rounded px-2 py-1 text-xs"
                  />
                </div>
                <div>
                  <p className="text-xs text-gray-400 mb-0.5">Close date *</p>
                  <input
                    type="date"
                    value={a.close_date || ''}
                    onChange={e => updateList('assessments', i, 'close_date', e.target.value)}
                    className="w-full border border-gray-200 rounded px-2 py-1 text-xs"
                  />
                </div>
                <div>
                  <p className="text-xs text-gray-400 mb-0.5">Close time</p>
                  <input
                    type="time"
                    value={a.close_time || ''}
                    onChange={e => updateList('assessments', i, 'close_time', e.target.value || null)}
                    className="w-full border border-gray-200 rounded px-2 py-1 text-xs"
                  />
                </div>
              </div>
            </div>
          ))}
          {(data.assessments || []).length === 0 && (
            <p className="text-xs text-gray-400">No assessments with dates were found in this outline.</p>
          )}
        </div>
      </section>

      {/* Passing requirements */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-semibold text-gray-700 text-sm">Passing Requirements</h3>
          <button
            onClick={() => {
              const next = JSON.parse(JSON.stringify(data))
              next.passingRequirements = [...(next.passingRequirements || []), '']
              onChange(next)
            }}
            className="text-xs text-blue-600 hover:text-blue-800"
          >
            + Add
          </button>
        </div>
        {(data.passingRequirements || []).map((req, i) => (
          <div key={i} className="flex gap-2 mb-2">
            <input
              value={req}
              onChange={e => {
                const next = JSON.parse(JSON.stringify(data))
                next.passingRequirements[i] = e.target.value
                onChange(next)
              }}
              className="flex-1 border border-gray-200 rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              onClick={() => {
                const next = JSON.parse(JSON.stringify(data))
                next.passingRequirements.splice(i, 1)
                onChange(next)
              }}
              className="text-red-400 hover:text-red-600 text-sm"
            >
              ✕
            </button>
          </div>
        ))}
      </section>
    </div>
  )
}

export default function ConfirmationScreen({ pendingCourses, onConfirm, onCancel }) {
  const [courses, setCourses] = useState(pendingCourses.map(c => JSON.parse(JSON.stringify(c))))

  const updateCourse = (idx, updated) => {
    setCourses(prev => prev.map((c, i) => i === idx ? updated : c))
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between sticky top-0 z-10">
        <div>
          <h1 className="text-lg font-bold text-gray-900">Review Parsed Data</h1>
          <p className="text-xs text-gray-500">Review and edit before saving — {courses.length} course{courses.length !== 1 ? 's' : ''}</p>
        </div>
        <div className="flex gap-3">
          <button
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border border-gray-200 text-sm text-gray-700 hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            onClick={() => onConfirm(courses)}
            className="px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700"
          >
            Confirm &amp; Save All
          </button>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-8 space-y-8">
        {courses.map((course, idx) => (
          <div key={idx} className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
            <div className="bg-blue-50 border-b border-blue-100 px-6 py-4">
              <h2 className="font-bold text-gray-900">
                {course.courseCode || 'Unknown Code'} — {course.courseName || 'Unknown Course'}
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">
                {course.semester} {course.year}
              </p>
            </div>
            <div className="p-6">
              <CourseForm data={course} onChange={updated => updateCourse(idx, updated)} />
            </div>
          </div>
        ))}
      </main>
    </div>
  )
}
