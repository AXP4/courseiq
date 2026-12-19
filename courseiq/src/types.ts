// One source of truth: these shapes are defined and checked on the server.
export type { Child, Component, Course, Person, Section } from '../../server/src/parse/schema.ts'
export type { Color, SavedCourse, Score, Scores, Season, SelectedSections, Semester, SemesterDates } from '../../server/src/shapes.ts'
export type { User } from '../../server/src/auth.ts'
import type { Course, SavedCourse, SelectedSections } from './types.ts'

export type SectionType = 'lectures' | 'labs' | 'tutorials' | 'seminars'
/** A parsed outline that isn't saved yet */
export type Draft = { parseId: string | null; data: Course; selectedSections: SelectedSections }
export type CourseChanges = Partial<Pick<SavedCourse, 'data' | 'selectedSections' | 'color' | 'scores'>>
