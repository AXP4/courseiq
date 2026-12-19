import { api } from './api'
import { isDevMode } from './devMode'
import { MOCK_COURSE } from './mockData'

/** Uploads one PDF; the server checks it, reads it with Claude and returns the course. */
export async function parseOutline(file) {
  if (isDevMode()) {
    await new Promise(r => setTimeout(r, 700))
    return structuredClone(MOCK_COURSE)
  }
  const { course, warnings, firstWeek } = await api('/parse', { method: 'POST', body: file })
  return { ...toAppCourse(course, firstWeek), parseWarnings: warnings.map(w => w.message) }
}

// ── Temporary: server format → the format the v3 screens use ────────────────
// Goes away in Phase 4, when the screens are rewritten for the server format.

const SECTION_TYPES = { lectures: 'Lecture', labs: 'Lab', tutorials: 'Tutorial', seminars: 'Seminar' }

function guessType(name) {
  if (/\blabs?\b|laborator/i.test(name)) return 'lab'
  if (/quiz/i.test(name)) return 'quiz'
  if (/exam|midterm|\btests?\b|\bfinal$/i.test(name)) return 'exam'
  return /assignment|homework|project|report|essay|paper|reflection/i.test(name) ? 'assignment' : 'other'
}

function toSections(course) {
  return Object.entries(SECTION_TYPES).flatMap(([key, sectionType]) => course.sections[key].map(s => {
    const teachers = course.instructors.filter(p => p.sections[key].some(id => id === 'ALL' || id === s.section_id))
    const [main] = teachers
    return {
      section: s.section_id,
      sectionType,
      meetingDays: s.meeting_days,
      meetingTime: s.meeting_time ?? '',
      instructor: {
        name: teachers.map(p => p.name).join(', '),
        email: main?.email ?? '',
        office: main?.office ?? '',
        officeHours: main?.office_hours ?? '',
      },
    }
  }))
}

// A start the server worked out from real dates is passed on as a date, because the
// student's own semester dates may count weeks differently
function firstDate(child, firstWeek) {
  if (child.open_date) return child.open_date
  if (!child.skip_weeks.length || !child.starts_week || !firstWeek) return null
  const d = new Date(`${firstWeek}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + (child.starts_week - 1) * 7)
  return d.toISOString().slice(0, 10)
}

function toAssessment(child, component, firstWeek) {
  const pattern = child.date_source === 'computed_from_pattern'
  const numberedWeek = child.date_source === 'week_number' && (child.close_week ?? child.open_week)
  return {
    name: child.name,
    weight: child.weight_percent,
    points_value: child.points_value,
    type: guessType(`${component.name} ${child.name}`),
    in_class: child.in_class,
    date_source: child.date_source === 'week_number' ? 'unknown' : child.date_source,
    needs_semester_start: pattern,
    requires_section_selection: child.requires_section_selection,
    conditional: child.requires_student_choice,
    open_date: pattern ? null : child.open_date,
    open_time: child.open_time,
    close_date: pattern ? null : child.close_date,
    close_time: child.close_time,
    close_date_derived: child.due_days_before_next != null,
    open_day_of_week: child.open_day_of_week,
    // In the server format the same day twice means "due that same day"; the v3 calendar reads it as a week later
    close_day_of_week: child.close_day_of_week === child.open_day_of_week ? null : child.close_day_of_week,
    frequency: child.frequency,
    starts_week: child.starts_week,
    starts_week_explicit: child.starts_week != null,
    skip_weeks: child.skip_weeks,
    first_occurrence_date: pattern ? firstDate(child, firstWeek) : null,
    totalCount: pattern && component.children.length === 1 && !component.unknown_total ? component.total_count : null,
    date_hint: child.date_hint
      ?? (numberedWeek ? ['Week', numberedWeek, child.close_day_of_week ?? child.open_day_of_week].filter(Boolean).join(' ') : null),
  }
}

export function toAppCourse(course, firstWeek) {
  const minimumFor = name => course.pass_conditions.find(p => p.condition === 'min_percent' && p.assessment_name === name)
  return {
    courseCode: course.course_code ?? '',
    courseName: course.course_name ?? '',
    semester: course.semester?.split(' ')[0] ?? '',
    year: course.year ?? Number(course.semester?.split(' ')[1]),
    sections: toSections(course),
    teachingAssistants: course.teaching_assistants.map(p => ({ name: p.name, email: p.email ?? '' })),
    gradingComponents: course.grading_components.map(c => ({
      name: c.name,
      weight: c.weight_percent ?? 0,
      dropLowest: c.counting_system === 'drop_lowest_x' || c.counting_system === 'best_x',
      unknownTotal: c.unknown_total,
      totalCount: c.total_count ?? 1,
      countedCount: c.counted_count ?? c.total_count ?? 1,
      pointsMax: c.points_max,
      pointsAvailable: c.points_available,
      mandatoryMinimum: minimumFor(c.name)?.value ?? null,
      mandatoryMinimumNote: '',
    })),
    letterGradeScale: course.grade_scale,
    passingRequirements: course.pass_conditions.map(p => p.note ?? `${p.assessment_name}: ${p.condition.replace('_', ' ')} ${p.value ?? ''}`.trim()),
    latePenaltyPolicy: course.late_policy ?? '',
    assessments: course.grading_components.flatMap(c => c.children.length
      ? c.children.map(child => toAssessment(child, c, firstWeek))
      : [{ name: c.name, weight: c.weight_percent, type: guessType(c.name), date_source: 'unknown', open_date: null, close_date: null }]),
    startDate: course.term_start_date,
    endDate: course.term_end_date,
  }
}
