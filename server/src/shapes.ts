// What the website saves and loads. The website imports the types from here, so both sides always agree.
import { z } from 'zod'
import { courseSchema } from './parse/schema.ts'

export const SECTION_TYPES = ['lectures', 'labs', 'tutorials', 'seminars'] as const

const hex = z.string().regex(/^#[0-9A-Fa-f]{6}$/)
const mark = z.string().max(12) // kept as typed, so "" means "not entered yet"

const colorSchema = z.object({ bg: hex, light: hex, text: hex, border: hex })
const selectedSectionsSchema = z.partialRecord(z.enum(SECTION_TYPES), z.string().max(40))
const scoreSchema = z.object({ mode: z.enum(['items', 'overall']), overall: mark, items: z.array(mark).max(100) })
const scoresSchema = z.record(z.string().max(300), scoreSchema)

export const newCourseSchema = z.object({
  semesterId: z.uuid(),
  parseId: z.uuid().nullish(),
  data: courseSchema,
  selectedSections: selectedSectionsSchema.default({}),
  color: colorSchema,
})

export const courseChangesSchema = z.strictObject({
  data: courseSchema, selectedSections: selectedSectionsSchema, color: colorSchema, scores: scoresSchema,
}).partial()

const day = z.iso.date()
const optionalDay = day.nullish().transform(v => v ?? null)
export const semesterDatesSchema = z.object({
  firstDayOfClasses: day, lastDayOfClasses: day,
  startOfExams: optionalDay, endOfExams: optionalDay,
  termBreakStart: optionalDay, termBreakEnd: optionalDay,
})

export type Color = z.infer<typeof colorSchema>
export type SelectedSections = z.infer<typeof selectedSectionsSchema>
export type Score = z.infer<typeof scoreSchema>
export type Scores = z.infer<typeof scoresSchema>
export type SemesterDates = z.infer<typeof semesterDatesSchema>

export type Season = 'Winter' | 'Spring' | 'Summer' | 'Fall'
export type Semester = SemesterDates & { id: string; season: Season; year: number }
export type SavedCourse = {
  id: string
  semesterId: string
  data: z.infer<typeof courseSchema>
  selectedSections: SelectedSections
  color: Color
  scores: Scores
}
