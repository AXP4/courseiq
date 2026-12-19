// Small questions about a course: which section, what kind of item, what it's called, what it weighs.
import type { Child, Component, Course, Person, SavedCourse, Section, SectionType } from '../types.ts'

export const SECTION_NAMES: Record<SectionType, string> = { lectures: 'Lecture', labs: 'Lab', tutorials: 'Tutorial', seminars: 'Seminar' }
export const SECTION_TYPES = Object.keys(SECTION_NAMES) as SectionType[]

export type Kind = 'exam' | 'quiz' | 'lab' | 'assignment' | 'other'
export const KIND_NAMES: Record<Kind, string> = { exam: 'Exam', quiz: 'Quiz', lab: 'Lab', assignment: 'Assignment', other: 'Event' }

export function kindOf(child: Child, component: Component): Kind {
  const name = `${component.name} ${child.name}`
  if (/\blabs?\b|laborator/i.test(name)) return 'lab'
  if (/quiz/i.test(name)) return 'quiz'
  if (/exam|midterm|\btests?\b|\bfinal$/i.test(name)) return 'exam'
  return /assignment|homework|project|report|essay|paper|reflection/i.test(name) ? 'assignment' : 'other'
}

type WithSections = Pick<SavedCourse, 'data' | 'selectedSections'>

/** The student's section of this type. With only one there's nothing to choose. */
export function sectionOf({ data, selectedSections }: WithSections, type: SectionType): Section | undefined {
  const sections = data.sections[type]
  return sections.length === 1 ? sections[0] : sections.find(s => s.section_id === selectedSections[type])
}
export const typesToChoose = (data: Course) => SECTION_TYPES.filter(t => data.sections[t].length > 1)

/** Which of the student's classes an item belongs to: what the outline says, else the usual place for its kind */
export function classOf(course: WithSections, child: Child, kind: Kind): Section | undefined {
  const order: SectionType[] = child.during ? [`${child.during}s`]
    : kind === 'lab' ? ['labs', 'tutorials']
    : kind === 'quiz' ? ['tutorials', 'labs']
    : ['labs', 'tutorials', 'seminars', 'lectures']
  for (const type of order) {
    const section = sectionOf(course, type)
    if (section?.meeting_days.length) return section
    // Their lab exists but isn't chosen yet: ask, rather than guess from another class
    if (!section && course.data.sections[type].length > 1) return undefined
  }
}

export function lecturersOf(course: WithSections): Person[] {
  const lecture = sectionOf(course, 'lectures')
  const teaching = course.data.instructors.filter(p => p.sections.lectures.some(id => id === 'ALL' || id === lecture?.section_id))
  return teaching.length ? teaching : course.data.instructors
}

/** One child can stand for many items ("8 labs, every Friday"). How many, if known? */
export function itemCount(c: Component): number | null {
  return c.children.length === 1 && !c.unknown_total ? c.total_count : null
}

const singular = (name: string) => name
  .replace(/\s+\d+$/, '')
  .replace(/quizzes$/i, m => m.slice(0, 4))
  .replace(/(lab|assignment|exercise|report|reflection|tutorial|test|exam|project|problem set|reading)s$/i, '$1')
export const numbered = (name: string, n: number) => `${singular(name)} ${n}`

export const totalWeight = (data: Course) => {
  const sum = data.grading_components.reduce((s, c) => s + (c.weight_percent ?? 0), 0)
  return Math.round(sum * 100) / 100
}
export const weightsAreOff = (data: Course) => totalWeight(data) < 99 || totalWeight(data) > 101

export const minimumPercent = (data: Course, c: Component) => {
  const rule = data.pass_conditions.find(p => p.condition === 'min_percent' && p.assessment_name?.toLowerCase() === c.name.toLowerCase())
  return typeof rule?.value === 'number' ? rule.value : null
}

export function ruleText({ note, assessment_name, condition, value }: Course['pass_conditions'][number]): string {
  if (note) return note
  const what = assessment_name ?? 'the course work'
  return {
    min_percent: `You need at least ${value}% on ${what}.`,
    min_grade: `You need at least ${value} on ${what}.`,
    must_pass: `You must pass ${what}.`,
    attempt_all: `You must attempt every part of ${what}.`,
    submit_all: `You must submit every part of ${what}.`,
  }[condition]
}

export function countingText(c: Component): string | null {
  if (c.counting_system === 'points_cap') return c.points_max === null ? null : `Up to ${c.points_max}${c.points_available === null ? '' : ` of ${c.points_available}`} points count`
  if (c.counting_system === 'all') return null
  if (c.unknown_total || !c.counted_count) return c.total_count ? `Lowest ${c.total_count} dropped` : 'Lowest dropped'
  return `Best ${c.counted_count} of ${c.total_count} count`
}

export const newChild = (name: string): Child => ({
  name, weight_percent: null, points_value: null, modality: null, in_class: false, requires_section_selection: false, requires_student_choice: false,
  date_source: 'unknown', open_date: null, open_time: null, close_date: null, close_time: null, duration_minutes: null, due_days_before_next: null,
  during: null, skip_weeks: [], open_day_of_week: null, close_day_of_week: null, open_week: null, close_week: null, frequency: null, starts_week: null, date_hint: null,
})
export const newComponent = (): Component => ({
  name: '', weight_percent: 0, counting_system: 'all', total_count: 1, dropped_count: null, counted_count: 1, unknown_total: false,
  points_max: null, points_available: null, equal_weight: null, children_weight_type: null, weight_reallocation: [], children: [newChild('')],
})

/** The outline named a component but no items ("Final Exam 40%"): add one, so it shows up as "no date yet" */
export const withItems = (data: Course): Course => ({
  ...data, grading_components: data.grading_components.map(c => c.children.length ? c : { ...c, children: [newChild(c.name)] }),
})
