import { createHash } from 'node:crypto'
import express, { Router, type Request, type Response } from 'express'
import { createLimiter, requireUser } from '../auth.ts'
import { transaction, type Pool } from '../db.ts'
import { ApiError } from '../errors.ts'
import { AiError, MODEL, PROMPT_VERSION, type ReadOutline } from './claude.ts'
import { complete, mondayOf, usualWeek1 } from './complete.ts'
import { inspectPdf, MAX_BYTES } from './pdf.ts'
import { readCourse, type Course } from './schema.ts'
import { spentThisMonth, usageOf } from './usage.ts'

// Booked before each Claude call and replaced by the real cost after it (usually about $0.008)
const BOOKED_USD = 0.02

type Outcome = 'cache_hit' | 'parsed' | 'rejected_file' | 'rejected_quota' | 'rejected_spend_cap' | 'failed'
type Parse = { id: string; result: Course }
type FileInfo = { hash?: string; size?: number; pages?: number }

const rawBody = express.raw({ type: () => true, limit: MAX_BYTES })
async function readFile(req: Request, res: Response): Promise<Buffer> {
  await new Promise<void>((resolve, reject) => rawBody(req, res, (error?: unknown) => {
    if (!error) resolve()
    else reject((error as { type?: string }).type === 'entity.too.large' ? new ApiError(413, 'FILE_TOO_LARGE', 'That file is over 5 MB.') : error)
  }))
  if (!Buffer.isBuffer(req.body)) throw new ApiError(400, 'NOT_A_PDF', "That file isn't a PDF.")
  return req.body
}

function warningsFor(course: Course) {
  const warnings = course.outline_conflicts.map(c => ({ code: 'OUTLINE_CONFLICT', message: `${c.topic}: ${c.note}` }))
  const total = course.grading_components.reduce((sum, c) => sum + (c.weight_percent ?? 0), 0)
  if (total < 99 || total > 101) warnings.unshift({ code: 'WEIGHTS_NOT_100', message: `The weights add up to ${Math.round(total * 100) / 100}%, not 100%.` })
  return warnings
}

type Options = { pool: Pool; readOutline: ReadOutline; monthlyCapUsd: number }

export function parseRoutes({ pool, readOutline, monthlyCapUsd }: Options) {
  const router = Router()
  const limitUploads = createLimiter(60, 3600)
  const inProgress = new Map<string, Promise<Parse>>() // the same file uploaded twice at once is paid for once

  const log = (userId: string, outcome: Outcome, file: FileInfo, errorCode?: string) => pool.query(
    'INSERT INTO parse_requests (user_id, file_sha256, size_bytes, page_count, outcome, error_code) VALUES ($1, $2, $3, $4, $5, $6)',
    [userId, file.hash, file.size, file.pages, outcome, errorCode])

  async function findCached(hash: string): Promise<Parse | undefined> {
    const { rows } = await pool.query(
      'SELECT id, result FROM outline_parses WHERE file_sha256 = $1 AND model = $2 AND prompt_version = $3', [hash, MODEL, PROMPT_VERSION])
    return rows[0]
  }

  /** Checks every limit and books the expected cost, one request at a time. */
  const book = (userId: string, file: FileInfo) => transaction(pool, async db => {
    await db.query('SELECT pg_advisory_xact_lock(3, 0)')
    const usage = await usageOf(db, userId)
    if (usage.parsesThisSemester >= usage.semesterLimit)
      throw new ApiError(429, 'QUOTA_EXCEEDED', `You've used all ${usage.semesterLimit} uploads for this semester.`)
    if (usage.parsesToday >= usage.dailyLimit)
      throw new ApiError(429, 'QUOTA_EXCEEDED', `You've used all ${usage.dailyLimit} uploads for today.`, usage.secondsToMidnight)
    if (await spentThisMonth(db) + BOOKED_USD > monthlyCapUsd)
      throw new ApiError(503, 'SPEND_CAP_REACHED', 'CourseIQ has reached its AI budget for this month.')
    const { rows: [row] } = await db.query(
      `INSERT INTO parse_requests (user_id, file_sha256, size_bytes, page_count, outcome, cost_usd) VALUES ($1, $2, $3, $4, 'pending', $5) RETURNING id`,
      [userId, file.hash, file.size, file.pages, BOOKED_USD])
    return row.id as string
  })

  async function payForParse(bookingId: string, pdf: Buffer, hash: string): Promise<Parse> {
    const settle = (outcome: Outcome, cost: number, errorCode?: string, input = 0, output = 0) => pool.query(
      'UPDATE parse_requests SET outcome = $2, cost_usd = $3, error_code = $4, input_tokens = $5, output_tokens = $6 WHERE id = $1',
      [bookingId, outcome, cost, errorCode, input, output])

    let reading
    try {
      reading = await readOutline(pdf)
    } catch (error) {
      const known = error instanceof AiError
      await settle('failed', known && !error.charged ? 0 : BOOKED_USD, known ? error.code : 'INTERNAL')
      throw error
    }

    const { raw, stopReason, inputTokens, outputTokens, cacheReadTokens, costUsd } = reading
    const fail = async (code: string, message: string) => {
      await settle('failed', costUsd, code, inputTokens + cacheReadTokens, outputTokens)
      return new AiError(code, message, true)
    }
    if (stopReason === 'refusal') throw await fail('AI_REFUSED', 'The AI declined to read this file.')
    if (stopReason === 'max_tokens') throw await fail('AI_TRUNCATED', 'The answer was cut off. Please try again.')
    let result: Course
    try {
      result = readCourse(raw)
    } catch (error) {
      console.error('Claude returned an unexpected shape:', error)
      throw await fail('AI_INVALID_OUTPUT', "The AI's answer didn't make sense. Please try again.")
    }
    const { rows: [row] } = await pool.query(`
      INSERT INTO outline_parses (file_sha256, model, prompt_version, result, input_tokens, output_tokens, cache_read_tokens, cost_usd)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT (file_sha256, model, prompt_version) DO UPDATE SET result = excluded.result RETURNING id`,
      [hash, MODEL, PROMPT_VERSION, JSON.stringify(result), inputTokens, outputTokens, cacheReadTokens, costUsd])
    await settle('parsed', costUsd, undefined, inputTokens + cacheReadTokens, outputTokens)
    return { id: row.id, result }
  }

  async function firstWeek(semester: string | null) {
    const [season, year = ''] = (semester ?? '').split(' ')
    const { rows: [row] } = await pool.query('SELECT first_day_of_classes AS day FROM semesters WHERE season = $1 AND year::text = $2', [season, year])
    return row ? mondayOf(row.day) : usualWeek1(semester)
  }

  // Cheap checks first; paying Claude comes last
  router.post('/', requireUser(pool), async (req, res) => {
    const userId: string = res.locals.session.user.id
    limitUploads(userId)
    const file: FileInfo = {}
    let pdf, pdfText, hash
    try {
      pdf = await readFile(req, res)
      file.size = pdf.length
      hash = file.hash = createHash('sha256').update(pdf).digest('hex')
      const { pages, text } = await inspectPdf(pdf)
      file.pages = pages
      pdfText = text
    } catch (error) {
      if (error instanceof ApiError) await log(userId, 'rejected_file', file, error.code)
      throw error
    }

    let cached = true
    let parse = await (inProgress.get(hash) ?? findCached(hash))
    if (!parse) {
      let bookingId
      try {
        bookingId = await book(userId, file)
      } catch (error) {
        if (error instanceof ApiError) await log(userId, error.code === 'SPEND_CAP_REACHED' ? 'rejected_spend_cap' : 'rejected_quota', file, error.code)
        throw error
      }
      const running = inProgress.get(hash)
      if (running) {
        await pool.query('DELETE FROM parse_requests WHERE id = $1', [bookingId]) // someone else started it meanwhile
        parse = await running
      } else {
        cached = false
        const job = payForParse(bookingId, pdf, hash)
        inProgress.set(hash, job)
        try { parse = await job } finally { inProgress.delete(hash) }
      }
    }
    if (cached) await log(userId, 'cache_hit', file)

    const { result } = parse
    if (!result.course_code && !result.grading_components.length)
      throw new ApiError(422, 'NOT_AN_OUTLINE', "That doesn't look like a course outline.")
    // Done on every request, not stored, so better code or corrected semester dates also fix old parses
    const week1 = await firstWeek(result.semester)
    const course = complete(result, pdfText, week1)
    res.json({ parseId: parse.id, cached, course, firstWeek: week1, warnings: warningsFor(course) })
  })

  return router
}
