// The shape Claude must return (docs/03-data-model.md). Missing fields become null or []; wrong types are rejected.
import { z } from 'zod'

const optional = <T extends z.ZodType>(item: T) => item.nullish().transform(v => v ?? null)
const list = <T extends z.ZodType>(item: T) => z.array(item).nullish().transform(v => v ?? [])

const text = optional(z.string())
const num = optional(z.number())
const bool = z.boolean().nullish().transform(v => v ?? false)
const date = optional(z.iso.date())
const time = optional(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/))
const weekday = z.enum(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'])

const perType = <T extends z.ZodType>(item: T) => z.object({ lectures: list(item), labs: list(item), tutorials: list(item), seminars: list(item) })

const section = z.object({
  section_id: z.string(), type: text, meeting_days: list(weekday), meeting_time: text, location: text, carries_attendance: bool,
})

const person = z.object({
  name: z.string(), email: text, phone: text, office: text, office_hours: text,
  sections: perType(z.string()).nullish().transform(v => v ?? { lectures: [], labs: [], tutorials: [], seminars: [] }),
})

const child = z.object({
  name: z.string(),
  weight_percent: num,
  points_value: num,
  modality: optional(z.enum(['in_person', 'online'])),
  in_class: bool,
  requires_section_selection: bool,
  requires_student_choice: bool,
  date_source: z.enum(['explicit', 'computed_from_pattern', 'week_number', 'unknown']),
  open_date: date, open_time: time, close_date: date, close_time: time,
  duration_minutes: num,
  due_days_before_next: num,
  during: optional(z.enum(['lecture', 'lab', 'tutorial', 'seminar'])),
  skip_weeks: list(z.iso.date()),
  open_day_of_week: optional(weekday), close_day_of_week: optional(weekday),
  open_week: num, close_week: num,
  frequency: optional(z.enum(['weekly', 'biweekly'])),
  starts_week: num,
  date_hint: text,
})

const component = z.object({
  name: z.string(),
  weight_percent: num,
  counting_system: z.enum(['all', 'drop_lowest_x', 'best_x', 'points_cap']),
  total_count: num, dropped_count: num, counted_count: num,
  unknown_total: bool,
  points_max: num, points_available: num,
  equal_weight: optional(z.boolean()),
  children_weight_type: text,
  weight_reallocation: list(z.object({
    trigger: text, condition_note: text, from_assessment: text, to_assessment: text, from_weight: num, to_weight: num,
  })),
  children: list(child),
})

export const courseSchema = z.object({
  course_code: text, course_name: text, semester: text, year: num,
  term_start_date: date, term_end_date: date,
  sections: perType(section),
  instructors: list(person),
  teaching_assistants: list(person),
  grading_components: z.array(component),
  grade_scale: list(z.object({ letter: z.string(), min: num, max: num })),
  pass_conditions: list(z.object({
    assessment_name: text,
    condition: z.enum(['min_percent', 'min_grade', 'must_pass', 'attempt_all', 'submit_all']),
    value: optional(z.union([z.number(), z.string()])),
    note: text,
  })),
  outline_conflicts: list(z.object({ topic: z.string(), note: z.string() })),
  late_policy: text, ai_policy: text,
})

export type Course = z.infer<typeof courseSchema>
export type Child = z.infer<typeof child>
export type Component = z.infer<typeof component>
export type Section = z.infer<typeof section>
export type Person = z.infer<typeof person>

/** Claude's raw text → checked course. Throws if it isn't JSON or has the wrong shape. */
export const readCourse = (raw: string): Course =>
  courseSchema.parse(JSON.parse(raw.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '')))
