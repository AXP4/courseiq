import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import { Router, type Request, type RequestHandler } from 'express'
import { transaction, type Pool } from './db.ts'
import type { SendLoginCode } from './email.ts'
import { ApiError } from './errors.ts'

export type User = { id: string; email: string; displayName: string | null; role: 'student' | 'admin' }
type Session = { id: string; user: User }

// No "+": name+1@ and name+2@ reach the same inbox, so each would be an extra account with its own quota
const UCALGARY_EMAIL = /^[a-z0-9._-]{1,64}@ucalgary\.ca$/
const SESSION_DAYS = 90
const MAX_ATTEMPTS = 5

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex')

// Azure's proxy reports "1.2.3.4:5678"; the port changes on every connection
const clientIp = (req: Request) => (req.ip ?? 'unknown').replace(/^(\d+\.\d+\.\d+\.\d+):\d+$/, '$1')

function readEmail(body: unknown): string {
  const raw = (body as { email?: unknown } | undefined)?.email
  const email = typeof raw === 'string' ? raw.trim().toLowerCase() : ''
  if (!UCALGARY_EMAIL.test(email)) throw new ApiError(400, 'NOT_UCALGARY_EMAIL', 'Use your @ucalgary.ca email address.')
  return email
}

const tooMany = (seconds: number) =>
  new ApiError(429, 'RATE_LIMITED', 'Too many tries. Please wait a bit.', Math.max(1, Math.ceil(seconds)))

/** Counts tries per key in memory. Enough for one server; the 5-guess limit per code lives in the database. */
export function createLimiter(max: number, windowSeconds: number) {
  const seen = new Map<string, { count: number; resetAt: number }>()
  return (key: string) => {
    const now = Date.now()
    for (const [k, entry] of seen) if (entry.resetAt <= now) seen.delete(k)
    const entry = seen.get(key) ?? { count: 0, resetAt: now + windowSeconds * 1000 }
    seen.set(key, entry)
    if (++entry.count > max) throw tooMany((entry.resetAt - now) / 1000)
  }
}

type Options = { pool: Pool; sendLoginCode: SendLoginCode; codePepper: string; adminEmails: string[] }

export function authRoutes({ pool, sendLoginCode, codePepper, adminEmails }: Options) {
  const router = Router()
  const limitVerify = createLimiter(30, 3600)
  const hashCode = (email: string, code: string) => createHmac('sha256', codePepper).update(`${email}:${code}`).digest('hex')

  router.post('/request-code', async (req, res) => {
    const email = readEmail(req.body)
    const ip = clientIp(req)
    const code = String(randomInt(1_000_000)).padStart(6, '0')

    const id = await transaction(pool, async db => {
      // One request at a time per IP and per email, so parallel requests can't slip past the limits
      await db.query('SELECT pg_advisory_xact_lock(1, hashtext($1))', [ip])
      await db.query('SELECT pg_advisory_xact_lock(2, hashtext($1))', [email])
      await db.query(`DELETE FROM login_codes WHERE created_at < now() - interval '1 day'`)
      const { rows: [wait] } = await db.query(`
        SELECT greatest(
          (SELECT 60 - extract(epoch FROM now() - max(created_at)) FROM login_codes WHERE email = $1),
          (SELECT 3600 - extract(epoch FROM now() - min(created_at)) FROM login_codes
            WHERE email = $1 AND created_at > now() - interval '1 hour' HAVING count(*) >= 5),
          (SELECT 3600 - extract(epoch FROM now() - min(created_at)) FROM login_codes
            WHERE request_ip = $2 AND created_at > now() - interval '1 hour' HAVING count(*) >= 20)
        )::float AS seconds`, [email, ip])
      if (wait.seconds > 0) throw tooMany(wait.seconds)
      const { rows: [row] } = await db.query(
        `INSERT INTO login_codes (email, code_hash, expires_at, request_ip) VALUES ($1, $2, now() + interval '10 minutes', $3) RETURNING id`,
        [email, hashCode(email, code), ip])
      return row.id as string
    })

    try {
      await sendLoginCode(email, code)
    } catch (error) {
      console.error('Sending a login code failed:', error)
      await pool.query('DELETE FROM login_codes WHERE id = $1', [id]) // let them try again right away
      throw new ApiError(502, 'EMAIL_FAILED', "We couldn't send the email. Please try again.")
    }
    res.json({ ok: true })
  })

  router.post('/verify-code', async (req, res) => {
    limitVerify(clientIp(req))
    const email = readEmail(req.body)
    const code = typeof req.body.code === 'string' ? req.body.code.trim() : ''
    const invalid = new ApiError(400, 'CODE_INVALID', 'That code is wrong or has expired.')
    if (!/^\d{6}$/.test(code)) throw invalid

    // Only the newest code counts. The try is counted before comparing, so parallel guesses can't get extra tries.
    const { rows: [pending] } = await pool.query(`
      UPDATE login_codes SET attempts = attempts + 1
      WHERE id = (SELECT id FROM login_codes WHERE email = $1 ORDER BY created_at DESC LIMIT 1)
        AND used_at IS NULL AND expires_at > now()
      RETURNING id, code_hash, attempts`, [email])
    if (!pending) throw invalid
    if (pending.attempts > MAX_ATTEMPTS) throw new ApiError(429, 'TOO_MANY_ATTEMPTS', 'Too many wrong tries. Request a new code.')
    if (!timingSafeEqual(Buffer.from(pending.code_hash), Buffer.from(hashCode(email, code)))) throw invalid

    const token = randomBytes(32).toString('base64url')
    const session = await transaction(pool, async db => {
      const used = await db.query('UPDATE login_codes SET used_at = now() WHERE id = $1 AND used_at IS NULL', [pending.id])
      if (used.rowCount !== 1) throw invalid
      const { rows: [user] } = await db.query(`
        INSERT INTO users (email, role, last_login_at) VALUES ($1, $2, now())
        ON CONFLICT (email) DO UPDATE SET role = excluded.role, last_login_at = now()
        RETURNING id, email, display_name AS "displayName", role, is_disabled`,
        [email, adminEmails.includes(email) ? 'admin' : 'student'])
      if (user.is_disabled) throw new ApiError(403, 'ACCOUNT_DISABLED', 'This account has been disabled.')
      await db.query('DELETE FROM sessions WHERE expires_at <= now()')
      const { rows: [row] } = await db.query(
        `INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, $2, now() + make_interval(days => $3)) RETURNING expires_at`,
        [user.id, sha256(token), SESSION_DAYS])
      const { is_disabled: _, ...profile } = user
      return { expiresAt: row.expires_at, user: profile as User }
    })
    res.json({ token, ...session })
  })

  router.post('/logout', requireUser(pool), async (_req, res) => {
    await pool.query('DELETE FROM sessions WHERE id = $1', [(res.locals.session as Session).id])
    res.json({ ok: true })
  })

  router.post('/logout-all', requireUser(pool), async (_req, res) => {
    await pool.query('DELETE FROM sessions WHERE user_id = $1', [(res.locals.session as Session).user.id])
    res.json({ ok: true })
  })

  return router
}

/** Use after requireUser. */
export const requireAdmin: RequestHandler = (_req, res, next) => {
  if ((res.locals.session as Session).user.role !== 'admin') throw new ApiError(403, 'ADMIN_ONLY', 'Only the admin can do that.')
  next()
}

/** Looks the token up in the database on every request, so logging out or disabling an account works instantly. */
export function requireUser(pool: Pool): RequestHandler {
  return async (req, res, next) => {
    const token = /^Bearer ([\w-]{43})$/.exec(req.get('authorization') ?? '')?.[1]
    const { rows: [row] } = token ? await pool.query(`
      SELECT s.id AS session_id, s.last_used_at < now() - interval '1 day' AS stale,
             u.id, u.email, u.display_name, u.role, u.is_disabled
      FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now()`, [sha256(token)]) : { rows: [] }
    if (!row) throw new ApiError(401, 'UNAUTHENTICATED', 'Please log in.')
    if (row.is_disabled) throw new ApiError(403, 'ACCOUNT_DISABLED', 'This account has been disabled.')
    // Every use pushes the 90 days forward, written at most once a day
    if (row.stale) await pool.query('UPDATE sessions SET last_used_at = now(), expires_at = now() + make_interval(days => $2) WHERE id = $1', [row.session_id, SESSION_DAYS])
    res.locals.session = {
      id: row.session_id,
      user: { id: row.id, email: row.email, displayName: row.display_name, role: row.role },
    } satisfies Session
    next()
  }
}
