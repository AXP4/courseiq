import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, beforeEach, test } from 'node:test'
import { createApp } from '../src/app.ts'
import { createPool, migrate } from '../src/db.ts'
import { AiError, type Reading } from '../src/parse/claude.ts'

const pool = createPool('postgres://courseiq@127.0.0.1:5433/courseiq_test_parse')
let base = ''
let close = () => {}
let calls = 0
let answer: () => Promise<Reading> | Reading

const item = (more: object) => ({ name: 'Quiz', date_source: 'unknown', ...more })
const OUTLINE = {
  course_code: 'ABCD 201', course_name: 'Example', semester: 'Fall 2027', year: 2027,
  sections: { lectures: [], labs: [], tutorials: [], seminars: [] },
  instructors: [{ name: 'Jane Example', email: 'jane@ucalgary.ca' }],
  grading_components: [
    { name: 'Labs', weight_percent: 60, counting_system: 'drop_lowest_x', total_count: 8, dropped_count: 2, equal_weight: true, children: [
      item({ name: 'Labs', date_source: 'computed_from_pattern', frequency: 'weekly', close_day_of_week: 'Friday', open_date: '2027-09-17' })] },
    { name: 'Final', weight_percent: 40, counting_system: 'all', total_count: 1, children: [item({ name: 'Final' })] },
  ],
}
const reading = (course: unknown = OUTLINE, more: Partial<Reading> = {}): Reading => ({
  raw: typeof course === 'string' ? course : JSON.stringify(course), stopReason: 'end_turn',
  inputTokens: 100, outputTokens: 200, cacheReadTokens: 0, costUsd: 0.008, ...more,
})

/** A tiny valid PDF; a different tag makes a different file */
function pdf(tag: string, pages = 1): Buffer {
  const kids = Array.from({ length: pages }, (_, i) => `${i + 3} 0 R`).join(' ')
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${kids}] /Count ${pages} >>`,
    ...Array.from({ length: pages }, () => '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>')]
  let out = `%PDF-1.4\n%${tag}\n`
  const offsets = objects.map((o, i) => { const at = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return at })
  const xref = out.length
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`
  return Buffer.from(`${out}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`, 'latin1')
}

async function start(monthlyCapUsd = 3) {
  close()
  let code = ''
  const app = createApp({
    pool, codePepper: 'test-pepper', adminEmails: [], allowedOrigins: [], trustProxy: false, monthlyCapUsd,
    sendLoginCode: async (_email, sent) => { code = sent },
    readOutline: async () => { calls++; return answer() },
  })
  const server = app.listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`
  close = () => { server.close(); server.closeAllConnections() }
  return async (name: string) => {
    const post = (path: string, body: object) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const email = `${name}@ucalgary.ca`
    await post('/auth/request-code', { email })
    return (await (await post('/auth/verify-code', { email, code })).json() as { token: string }).token
  }
}

let login: (name: string) => Promise<string>
let token = ''
before(async () => { await migrate(pool) })
beforeEach(async () => {
  await pool.query('TRUNCATE users, login_codes, sessions, parse_requests, outline_parses, semesters CASCADE')
  calls = 0
  answer = () => reading()
  login = await start()
  token = await login('student')
})
after(async () => { close(); await pool.end() })

async function upload(file: Buffer | string, as = token) {
  const res = await fetch(`${base}/parse`, {
    method: 'POST', headers: { 'Content-Type': 'application/pdf', ...(as && { Authorization: `Bearer ${as}` }) }, body: file as BodyInit,
  })
  const json = await res.json() as any
  return { status: res.status, json, code: json.error?.code as string | undefined }
}
const rows = async () => (await pool.query('SELECT outcome, error_code, cost_usd::float AS cost FROM parse_requests ORDER BY created_at')).rows

test('a PDF comes back as a finished course, and is logged with its cost', async () => {
  const { status, json } = await upload(pdf('a'))
  assert.equal(status, 200)
  assert.equal(json.cached, false)
  const [labs] = json.course.grading_components
  assert.equal(labs.counted_count, 6) // 8 - 2, done by code
  assert.equal(labs.children[0].starts_week, 3) // Sep 17 is in week 3 when classes start in the week of Sep 1
  assert.deepEqual(json.warnings, [])
  assert.deepEqual(await rows(), [{ outcome: 'parsed', error_code: null, cost: 0.008 }])
})

test('the admin\'s semester dates beat the usual ones, also for old parses', async () => {
  await upload(pdf('a'))
  await pool.query(`INSERT INTO semesters (season, year, first_day_of_classes, last_day_of_classes) VALUES ('Fall', 2027, '2027-09-08', '2027-12-08')`)
  const { json } = await upload(pdf('a'))
  assert.equal(json.cached, true)
  assert.equal(json.course.grading_components[0].children[0].starts_week, 2)
  assert.equal(json.firstWeek, '2027-09-06')
})

test('the same file is paid for once, also for another student, and does not use up their limit', async () => {
  await upload(pdf('a'))
  const friend = await login('friend')
  assert.equal((await upload(pdf('a'), friend)).json.cached, true)
  assert.equal((await upload(pdf('b'))).json.cached, false) // one byte different = another file
  assert.equal(calls, 2)
  const me = await (await fetch(`${base}/me`, { headers: { Authorization: `Bearer ${friend}` } })).json() as any
  assert.deepEqual(me.usage, { parsesToday: 0, dailyLimit: 10, parsesThisSemester: 0, semesterLimit: 25 })
})

test('the same file uploaded many times at the same moment is paid for once', async () => {
  let finish = () => {}
  const gate = new Promise<void>(resolve => { finish = resolve })
  answer = async () => { await gate; return reading() }
  const all = Array.from({ length: 6 }, () => upload(pdf('a')))
  while ((await pool.query(`SELECT 1 FROM parse_requests WHERE outcome = 'pending'`)).rowCount !== 1 || !calls) await new Promise(r => setTimeout(r, 10))
  finish()
  const results = await Promise.all(all)
  assert.ok(results.every(r => r.status === 200))
  assert.equal(calls, 1)
  assert.equal((await rows()).filter(r => r.cost > 0).length, 1)
})

test('files that are not OK are refused before Claude is called', async () => {
  assert.equal((await upload('hello, I am renamed to .pdf')).code, 'NOT_A_PDF')
  assert.equal((await upload('%PDF-1.4 but the rest is garbage')).code, 'NOT_A_PDF')
  assert.equal((await upload('')).code, 'NOT_A_PDF')
  assert.equal((await upload(pdf('long', 31))).code, 'TOO_MANY_PAGES')
  assert.equal((await upload(Buffer.concat([pdf('big'), Buffer.alloc(5 * 1024 * 1024)]))).code, 'FILE_TOO_LARGE')
  assert.equal((await upload(pdf('a'), '')).status, 401)
  assert.equal(calls, 0)
  assert.deepEqual(new Set((await rows()).map(r => r.outcome)), new Set(['rejected_file']))
  assert.equal((await upload(pdf('ok', 30))).status, 200)
})

test('the 11th upload in a day is refused, also when all are sent at once', async () => {
  const results = await Promise.all(Array.from({ length: 13 }, (_, i) => upload(pdf(`file${i}`))))
  assert.equal(results.filter(r => r.status === 200).length, 10)
  const refused = results.find(r => r.code === 'QUOTA_EXCEEDED')!
  assert.ok(refused.json.error.retryAfterSeconds > 0 && refused.json.error.retryAfterSeconds <= 25 * 3600)
  assert.equal(calls, 10)
  assert.equal((await upload(pdf('file0'), await login('friend'))).status, 200) // other students are not affected
})

test('the 26th upload in a semester is refused, without a countdown', async () => {
  // As if made just now but on no particular day: counted for the semester whatever today's date is
  await pool.query(`INSERT INTO parse_requests (user_id, outcome, cost_usd) SELECT id, 'parsed', 0.008 FROM users, generate_series(1, 25)`)
  const { code, json } = await upload(pdf('a'))
  assert.equal(code, 'QUOTA_EXCEEDED')
  assert.match(json.error.message, /semester/)
  assert.equal(json.error.retryAfterSeconds, undefined)
})

test('when the monthly budget is used up, new files are refused but known files still work', async () => {
  await upload(pdf('a'))
  login = await start(0.01)
  assert.equal((await upload(pdf('b'))).code, 'SPEND_CAP_REACHED')
  assert.equal((await upload(pdf('a'))).status, 200)
  assert.equal(calls, 1)
})

test('uploads at the same moment cannot overshoot the budget', async () => {
  login = await start(0.05) // room for two bookings of $0.02
  let finish = () => {}
  const gate = new Promise<void>(resolve => { finish = resolve })
  answer = async () => { await gate; return reading() }
  const all = Array.from({ length: 5 }, (_, i) => upload(pdf(`x${i}`)))
  while ((await rows()).length < 5) await new Promise(r => setTimeout(r, 10))
  finish()
  assert.equal((await Promise.all(all)).filter(r => r.status === 200).length, 2)
})

test('bad answers from Claude give a clear error, count toward the limit and are not cached', async () => {
  const cases: [Reading, string][] = [
    [reading('sorry, no'), 'AI_INVALID_OUTPUT'],
    [reading({ ...OUTLINE, grading_components: [{ name: 'Labs', weight_percent: '60%', counting_system: 'all' }] }), 'AI_INVALID_OUTPUT'],
    [reading('{"course_code": "AB', { stopReason: 'max_tokens' }), 'AI_TRUNCATED'],
    [reading('', { stopReason: 'refusal' }), 'AI_REFUSED'],
  ]
  for (const [bad, code] of cases) {
    answer = () => bad
    assert.equal((await upload(pdf('a'))).code, code)
  }
  assert.equal((await rows()).filter(r => r.outcome === 'failed' && r.cost === 0.008).length, 4)
  answer = () => reading()
  assert.equal((await upload(pdf('a'))).json.cached, false)
})

test('a busy AI is free to retry; a lost connection is counted as if it was billed', async () => {
  answer = () => { throw new AiError('AI_BUSY', 'busy', false, 12) }
  const busy = await upload(pdf('a'))
  assert.deepEqual([busy.status, busy.code, busy.json.error.retryAfterSeconds], [503, 'AI_BUSY', 12])
  answer = () => { throw new AiError('AI_UNAVAILABLE', 'lost', true) }
  assert.equal((await upload(pdf('a'))).code, 'AI_UNAVAILABLE')
  assert.deepEqual((await rows()).map(r => r.cost), [0, 0.02])
})

test('problems in the outline become warnings, and a random PDF is refused', async () => {
  answer = () => reading({ ...OUTLINE, grading_components: [OUTLINE.grading_components[0]], outline_conflicts: [{ topic: 'Labs', note: 'says 1 and 2 dropped' }] })
  assert.deepEqual((await upload(pdf('a'))).json.warnings.map((w: any) => w.code), ['WEIGHTS_NOT_100', 'OUTLINE_CONFLICT'])
  answer = () => reading({ ...OUTLINE, course_code: null, grading_components: [] })
  assert.equal((await upload(pdf('recipe'))).code, 'NOT_AN_OUTLINE')
  await upload(pdf('recipe'))
  assert.equal(calls, 2) // remembered, so not paid for again
})
