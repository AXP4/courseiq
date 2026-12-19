import type { PoolClient } from 'pg'
import type { Pool } from '../db.ts'

export const DAILY_LIMIT = 10
export const SEMESTER_LIMIT = 25

// Days and months follow Calgary time. A "semester" is Jan-Apr, May-Aug or Sep-Dec.
const LOCAL = `(now() AT TIME ZONE 'America/Edmonton')`
const DAY_START = `(date_trunc('day', ${LOCAL}) AT TIME ZONE 'America/Edmonton')`
const DAY_END = `((date_trunc('day', ${LOCAL}) + interval '1 day') AT TIME ZONE 'America/Edmonton')`
const MONTH_START = `(date_trunc('month', ${LOCAL}) AT TIME ZONE 'America/Edmonton')`
const SEMESTER_START = `((date_trunc('month', ${LOCAL}) - make_interval(months => (extract(month FROM ${LOCAL})::int - 1) % 4)) AT TIME ZONE 'America/Edmonton')`

export type Usage = { parsesToday: number; dailyLimit: number; parsesThisSemester: number; semesterLimit: number; secondsToMidnight: number }

/** Anything that cost money counts, so a file that keeps failing can't be sent forever. */
export async function usageOf(db: Pool | PoolClient, userId: string): Promise<Usage> {
  const { rows: [row] } = await db.query(`
    SELECT count(*) FILTER (WHERE created_at >= ${DAY_START})::int AS "parsesToday",
           count(*)::int AS "parsesThisSemester",
           ceil(extract(epoch FROM ${DAY_END} - now()))::int AS "secondsToMidnight"
    FROM parse_requests WHERE user_id = $1 AND cost_usd > 0 AND created_at >= ${SEMESTER_START}`, [userId])
  return { ...row, dailyLimit: DAILY_LIMIT, semesterLimit: SEMESTER_LIMIT }
}

export async function spentThisMonth(db: Pool | PoolClient): Promise<number> {
  const { rows: [row] } = await db.query(`SELECT coalesce(sum(cost_usd), 0)::float AS usd FROM parse_requests WHERE created_at >= ${MONTH_START}`)
  return row.usd
}
