// Runs CourseIQ's own local Postgres on port 5433, separate from any other Postgres on this computer.
// Usage: node scripts/db.mjs start | stop
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'

const PORT = 5433
const DATA = fileURLToPath(new URL('../.pgdata', import.meta.url))

function findBin() {
  if (process.env.PG_BIN) return process.env.PG_BIN
  const root = 'C:/Program Files/PostgreSQL'
  const newest = fs.existsSync(root) && fs.readdirSync(root).filter(v => /^\d+$/.test(v)).sort((a, b) => b - a)[0]
  if (!newest) throw new Error('PostgreSQL not found. Install it, or set PG_BIN to its bin folder.')
  return path.join(root, newest, 'bin')
}

// Postgres keeps running after this script, so it must not hold on to our output
function run(tool, args, ok = [0]) {
  const { status, error } = spawnSync(path.join(findBin(), tool), args, { stdio: 'ignore', windowsHide: true })
  if (error) throw error
  if (!ok.includes(status)) throw new Error(`${tool} failed (exit ${status}). Log: ${path.join(DATA, 'server.log')}`)
  return status
}

const running = () => fs.existsSync(DATA) && run('pg_ctl', ['status', '-D', DATA], [0, 3, 4]) === 0

if (process.argv[2] === 'stop') {
  if (running()) run('pg_ctl', ['stop', '-D', DATA, '-m', 'fast', '-w'])
  console.log('Database stopped')
} else {
  if (!fs.existsSync(path.join(DATA, 'PG_VERSION'))) run('initdb', ['-D', DATA, '-U', 'courseiq', '-A', 'trust', '-E', 'UTF8', '--locale=C'])
  if (!running()) run('pg_ctl', ['start', '-D', DATA, '-w', '-l', path.join(DATA, 'server.log'), '-o', `-p ${PORT} -c listen_addresses=127.0.0.1`])
  const db = new pg.Client(`postgres://courseiq@127.0.0.1:${PORT}/postgres`)
  await db.connect()
  for (const name of ['courseiq', 'courseiq_test', 'courseiq_test_parse', 'courseiq_test_courses']) {
    const { rowCount } = await db.query('SELECT 1 FROM pg_database WHERE datname = $1', [name])
    if (!rowCount) await db.query(`CREATE DATABASE ${name}`)
  }
  await db.end()
  console.log(`Database ready on port ${PORT}`)
}
