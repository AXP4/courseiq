import { Router } from 'express'
import { z } from 'zod'
import { requireAdmin, requireUser } from './auth.ts'
import type { Pool } from './db.ts'
import { ApiError } from './errors.ts'
import { semesterDatesSchema, type SemesterDates } from './shapes.ts'

const COLUMNS = `id, season, year, first_day_of_classes AS "firstDayOfClasses", last_day_of_classes AS "lastDayOfClasses",
  start_of_exams AS "startOfExams", end_of_exams AS "endOfExams", term_break_start AS "termBreakStart", term_break_end AS "termBreakEnd"`

// These dates drive everyone's calendar, so catch typos here
function problemWith(d: SemesterDates, year: number): string | undefined {
  const given = Object.values(d).filter(v => v !== null)
  if (given.some(v => !v.startsWith(String(year)))) return `Every date must be in ${year}.`
  if (d.lastDayOfClasses <= d.firstDayOfClasses) return 'Classes must end after they start.'
  if (!d.startOfExams !== !d.endOfExams) return 'Enter both exam dates, or neither.'
  if (d.startOfExams && (d.startOfExams <= d.lastDayOfClasses || d.endOfExams! < d.startOfExams)) return 'Exams must start after classes end, and end after they start.'
  if (!d.termBreakStart !== !d.termBreakEnd) return 'Enter both term break dates, or neither.'
  if (d.termBreakStart && (d.termBreakStart <= d.firstDayOfClasses || d.termBreakEnd! < d.termBreakStart || d.termBreakEnd! >= d.lastDayOfClasses)) return 'The term break must fall between the first and last day of classes.'
}

export function semesterRoutes(pool: Pool) {
  const router = Router()
  router.use(requireUser(pool))

  router.get('/', async (_req, res) => {
    res.json({ semesters: (await pool.query(`SELECT ${COLUMNS} FROM semesters ORDER BY first_day_of_classes DESC`)).rows })
  })

  router.put('/:season/:year', requireAdmin, async (req, res) => {
    const { season } = req.params
    const year = Number(req.params.year)
    if (!['Winter', 'Spring', 'Summer', 'Fall'].includes(season as string) || !Number.isInteger(year) || year < 2020 || year > 2100)
      throw new ApiError(400, 'BAD_REQUEST', 'Unknown semester.')
    const { data: dates } = semesterDatesSchema.safeParse(req.body)
    if (!dates) throw new ApiError(400, 'INVALID_DATES', 'Enter at least the first and last day of classes.')
    const problem = problemWith(dates, year)
    if (problem) throw new ApiError(400, 'INVALID_DATES', problem)
    const { rows: [semester] } = await pool.query(`
      INSERT INTO semesters (season, year, first_day_of_classes, last_day_of_classes, start_of_exams, end_of_exams, term_break_start, term_break_end, updated_by)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      ON CONFLICT (season, year) DO UPDATE SET first_day_of_classes = excluded.first_day_of_classes, last_day_of_classes = excluded.last_day_of_classes,
        start_of_exams = excluded.start_of_exams, end_of_exams = excluded.end_of_exams, term_break_start = excluded.term_break_start,
        term_break_end = excluded.term_break_end, updated_by = excluded.updated_by, updated_at = now()
      RETURNING ${COLUMNS}`,
      [season, year, dates.firstDayOfClasses, dates.lastDayOfClasses, dates.startOfExams, dates.endOfExams, dates.termBreakStart, dates.termBreakEnd, res.locals.session.user.id])
    res.json({ semester })
  })

  // The database refuses to delete a semester that courses still point to (error 23503), so nobody's work can disappear
  router.delete('/:id', requireAdmin, async (req, res) => {
    const id = z.uuid().safeParse(req.params.id)
    const deleted = id.success && await pool.query('DELETE FROM semesters WHERE id = $1', [id.data]).catch(e => {
      if (e.code === '23503') throw new ApiError(409, 'SEMESTER_IN_USE', "Students have courses saved in this semester, so it can't be deleted.")
      throw e
    })
    if (!deleted || !deleted.rowCount) throw new ApiError(404, 'NOT_FOUND', 'Semester not found.')
    res.json({ ok: true })
  })

  return router
}
