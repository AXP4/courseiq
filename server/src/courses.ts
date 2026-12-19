import express, { Router } from 'express'
import type { z } from 'zod'
import { requireUser } from './auth.ts'
import { transaction, type Pool } from './db.ts'
import { ApiError } from './errors.ts'
import { courseChangesSchema, newCourseSchema } from './shapes.ts'

const MAX_PER_SEMESTER = 20
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const COLUMNS = `id, semester_id AS "semesterId", data, coalesce(selected_sections, '{}') AS "selectedSections", color, coalesce(scores, '{}') AS scores`

function check<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
  const result = schema.safeParse(body)
  // Postgres can't store the character \u0000
  if (!result.success || JSON.stringify(result.data).includes('\\u0000')) throw new ApiError(400, 'INVALID_COURSE', "That course couldn't be saved: some of its fields aren't valid.")
  return result.data
}

const notFound = () => new ApiError(404, 'NOT_FOUND', 'Course not found.')
function readId(id: unknown) {
  if (typeof id !== 'string' || !UUID.test(id)) throw notFound()
  return id
}

/** Every query includes user_id, so nobody can reach someone else's course, even with its id. */
export function courseRoutes(pool: Pool) {
  const router = Router()
  router.use(requireUser(pool), express.json({ limit: '300kb' }))

  router.get('/', async (req, res) => {
    const { rows } = await pool.query(`SELECT ${COLUMNS} FROM courses WHERE user_id = $1 AND semester_id = $2 ORDER BY created_at, id`,
      [res.locals.session.user.id, readId(req.query.semesterId)])
    res.json({ courses: rows })
  })

  router.post('/', async (req, res) => {
    const userId = res.locals.session.user.id
    const c = check(newCourseSchema, req.body)
    const course = await transaction(pool, async db => {
      await db.query('SELECT pg_advisory_xact_lock(4, hashtext($1))', [userId])
      const { rows: [found] } = await db.query(`
        SELECT (SELECT count(*)::int FROM courses WHERE user_id = $1 AND semester_id = s.id) AS count FROM semesters s WHERE s.id = $2`, [userId, c.semesterId])
      if (!found) throw new ApiError(400, 'UNKNOWN_SEMESTER', "That semester doesn't exist.")
      if (found.count >= MAX_PER_SEMESTER) throw new ApiError(409, 'TOO_MANY_COURSES', `You can save up to ${MAX_PER_SEMESTER} courses per semester.`)
      const { rows: [row] } = await db.query(`
        INSERT INTO courses (user_id, semester_id, parse_id, data, selected_sections, color)
        VALUES ($1, $2, (SELECT id FROM outline_parses WHERE id = $3), $4, $5, $6) RETURNING ${COLUMNS}`,
        [userId, c.semesterId, c.parseId ?? null, JSON.stringify(c.data), JSON.stringify(c.selectedSections), JSON.stringify(c.color)])
      return row
    })
    res.status(201).json({ course })
  })

  // Only the fields that are sent change
  router.patch('/:id', async (req, res) => {
    const c = check(courseChangesSchema, req.body)
    const json = (value: unknown) => value === undefined ? null : JSON.stringify(value)
    const { rows: [course] } = await pool.query(`
      UPDATE courses SET data = coalesce($3, data), selected_sections = coalesce($4, selected_sections),
        color = coalesce($5, color), scores = coalesce($6, scores), updated_at = now()
      WHERE id = $1 AND user_id = $2 RETURNING ${COLUMNS}`,
      [readId(req.params.id), res.locals.session.user.id, json(c.data), json(c.selectedSections), json(c.color), json(c.scores)])
    if (!course) throw notFound()
    res.json({ course })
  })

  router.delete('/:id', async (req, res) => {
    const { rowCount } = await pool.query('DELETE FROM courses WHERE id = $1 AND user_id = $2', [readId(req.params.id), res.locals.session.user.id])
    if (!rowCount) throw notFound()
    res.json({ ok: true })
  })

  // "Delete all my courses" in Settings
  router.delete('/', async (_req, res) => {
    await pool.query('DELETE FROM courses WHERE user_id = $1', [res.locals.session.user.id])
    res.json({ ok: true })
  })

  return router
}
