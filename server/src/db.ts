import fs from 'node:fs'
import pg from 'pg'

// Keep DATE columns as "YYYY-MM-DD" text, so time zones can't shift them by a day
pg.types.setTypeParser(pg.types.builtins.DATE, value => value)

export type Pool = pg.Pool
export const createPool = (connectionString: string) => new pg.Pool({ connectionString, max: 10 })

export async function transaction<T>(pool: Pool, work: (db: pg.PoolClient) => Promise<T>): Promise<T> {
  const db = await pool.connect()
  try {
    await db.query('BEGIN')
    const result = await work(db)
    await db.query('COMMIT')
    return result
  } catch (error) {
    await db.query('ROLLBACK')
    throw error
  } finally {
    db.release()
  }
}

const MIGRATIONS = new URL('../migrations/', import.meta.url)

/** Runs every migration file that hasn't run yet, all or nothing. */
export async function migrate(pool: Pool): Promise<string[]> {
  return transaction(pool, async db => {
    await db.query(`SELECT pg_advisory_xact_lock(hashtext('courseiq-migrate'))`)
    await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, run_at timestamptz NOT NULL DEFAULT now())')
    const done = new Set((await db.query('SELECT name FROM schema_migrations')).rows.map(r => r.name))
    const pending = fs.readdirSync(MIGRATIONS).filter(f => f.endsWith('.sql') && !done.has(f)).sort()
    for (const file of pending) {
      await db.query(fs.readFileSync(new URL(file, MIGRATIONS), 'utf8'))
      await db.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file])
    }
    return pending
  })
}
