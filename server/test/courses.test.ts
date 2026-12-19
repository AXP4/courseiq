import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, beforeEach, test } from 'node:test'
import { createApp } from '../src/app.ts'
import { createPool, migrate } from '../src/db.ts'

const pool = createPool('postgres://courseiq@127.0.0.1:5433/courseiq_test_courses')
let base = ''
let close = () => {}
let code = ''

const DATES = { firstDayOfClasses: '2026-09-01', lastDayOfClasses: '2026-12-04', startOfExams: '2026-12-08', endOfExams: '2026-12-18', termBreakStart: '2026-11-08', termBreakEnd: '2026-11-14' }
const COLOR = { bg: '#3B82F6', light: '#EFF6FF', text: '#1E40AF', border: '#BFDBFE' }
const DATA = {
  course_code: 'ABCD 201', course_name: 'Example', semester: 'Fall 2026', year: 2026,
  sections: { lectures: [], labs: [], tutorials: [], seminars: [] },
  grading_components: [{ name: 'Final', weight_percent: 100, counting_system: 'all', total_count: 1 }],
}

async function call(method: string, path: string, token: string, body?: unknown) {
  const res = await fetch(base + path, {
    method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: body === undefined ? undefined : JSON.stringify(body),
  })
  const json = await res.json() as any
  return { status: res.status, json, code: json.error?.code as string | undefined }
}
async function login(name: string) {
  const email = `${name}@ucalgary.ca`
  await call('POST', '/auth/request-code', '', { email })
  return (await call('POST', '/auth/verify-code', '', { email, code })).json.token as string
}

let ann = '', bob = '', admin = '', semesterId = ''
const save = (token: string, more: object = {}) => call('POST', '/courses', token, { semesterId, parseId: null, data: DATA, selectedSections: {}, color: COLOR, ...more })
const list = async (token: string, id = semesterId) => (await call('GET', `/courses?semesterId=${id}`, token)).json.courses

before(async () => {
  await migrate(pool)
  const app = createApp({
    pool, codePepper: 'test-pepper', adminEmails: ['boss@ucalgary.ca'], allowedOrigins: [], trustProxy: false, monthlyCapUsd: 3,
    sendLoginCode: async (_email, sent) => { code = sent }, readOutline: async () => { throw new Error('not used') },
  })
  const server = app.listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`
  close = () => { server.close(); server.closeAllConnections() }
  await pool.query('TRUNCATE users, login_codes, sessions, outline_parses, semesters CASCADE')
  ;[ann, bob, admin] = [await login('ann'), await login('bob'), await login('boss')]
})
beforeEach(async () => {
  await pool.query('TRUNCATE courses, semesters CASCADE')
  semesterId = (await call('PUT', '/semesters/Fall/2026', admin, DATES)).json.semester.id
})
after(async () => { close(); await pool.end() })

test('only the admin can set semester dates; everyone can read them', async () => {
  assert.equal((await call('PUT', '/semesters/Winter/2027', ann, DATES)).code, 'ADMIN_ONLY')
  assert.equal((await call('GET', '/semesters', '')).code, 'UNAUTHENTICATED')
  const { semesters } = (await call('GET', '/semesters', ann)).json
  assert.deepEqual(semesters, [{ id: semesterId, season: 'Fall', year: 2026, ...DATES }])
})

test('saving a semester again changes its dates and keeps its courses', async () => {
  await save(ann)
  const { json } = await call('PUT', '/semesters/Fall/2026', admin, { ...DATES, lastDayOfClasses: '2026-12-07' })
  assert.equal(json.semester.id, semesterId)
  assert.equal(json.semester.lastDayOfClasses, '2026-12-07')
  assert.equal((await list(ann)).length, 1)
})

test('only the admin can delete a semester, and only when it has no courses', async () => {
  assert.equal((await call('DELETE', `/semesters/${semesterId}`, ann)).code, 'ADMIN_ONLY')
  const { id } = (await save(ann)).json.course
  assert.equal((await call('DELETE', `/semesters/${semesterId}`, admin)).code, 'SEMESTER_IN_USE')
  assert.equal((await list(ann)).length, 1)
  await call('DELETE', `/courses/${id}`, ann)
  assert.equal((await call('DELETE', `/semesters/${semesterId}`, admin)).status, 200)
  assert.deepEqual((await call('GET', '/semesters', ann)).json.semesters, [])
  assert.equal((await call('DELETE', `/semesters/${semesterId}`, admin)).status, 404)
  assert.equal((await call('DELETE', '/semesters/nope', admin)).status, 404)
})

test('impossible semester dates are refused', async () => {
  for (const wrong of [
    { firstDayOfClasses: null }, { firstDayOfClasses: '2025-09-01' }, { lastDayOfClasses: '2026-08-01' }, { firstDayOfClasses: '2026-09-31' },
    { endOfExams: null }, { startOfExams: '2026-12-01' }, { termBreakEnd: null }, { termBreakStart: '2026-12-01', termBreakEnd: '2026-12-10' },
  ]) assert.equal((await call('PUT', '/semesters/Fall/2026', admin, { ...DATES, ...wrong })).code, 'INVALID_DATES', JSON.stringify(wrong))
  assert.equal((await call('PUT', '/semesters/Autumn/2026', admin, DATES)).status, 400)
  const spring = { firstDayOfClasses: '2026-05-04', lastDayOfClasses: '2026-06-15' } // no break, exams not known yet
  assert.equal((await call('PUT', '/semesters/Spring/2026', admin, spring)).status, 200)
})

test('a course can be saved, changed and deleted', async () => {
  const { status, json: { course } } = await save(ann, { selectedSections: { labs: 'B02' } })
  assert.equal(status, 201)
  assert.deepEqual(course.selectedSections, { labs: 'B02' })
  assert.deepEqual(course.scores, {})
  assert.deepEqual(course.data.grading_components[0].children, []) // missing fields are filled in

  const scores = { Final: { mode: 'overall', overall: '92', items: ['80'] } }
  assert.equal((await call('PATCH', `/courses/${course.id}`, ann, { scores })).status, 200)
  const [saved] = await list(ann)
  assert.deepEqual(saved.scores, scores)
  assert.deepEqual(saved.data, course.data) // untouched
  assert.deepEqual(saved.color, COLOR)

  assert.equal((await call('DELETE', `/courses/${course.id}`, ann)).status, 200)
  assert.equal((await list(ann)).length, 0)
})

test("nobody can see or change someone else's course", async () => {
  const { id } = (await save(ann)).json.course
  assert.deepEqual(await list(bob), [])
  assert.equal((await call('PATCH', `/courses/${id}`, bob, { scores: {} })).status, 404)
  assert.equal((await call('DELETE', `/courses/${id}`, bob)).status, 404)
  assert.equal((await call('DELETE', `/courses/${id}`, admin)).status, 404)
  await call('DELETE', '/courses', bob) // "delete all" only deletes your own
  assert.equal((await list(ann)).length, 1)
  assert.equal((await call('GET', `/courses?semesterId=${semesterId}`, '')).code, 'UNAUTHENTICATED')
})

test('courses stay in their own semester', async () => {
  const other = (await call('PUT', '/semesters/Summer/2026', admin, { firstDayOfClasses: '2026-06-29', lastDayOfClasses: '2026-08-12' })).json.semester.id
  await save(ann)
  assert.equal((await list(ann, other)).length, 0)
})

test('bad course data is refused', async () => {
  for (const wrong of [
    { data: { ...DATA, grading_components: [{ name: 'Final', weight_percent: '20%', counting_system: 'all' }] } },
    { data: { ...DATA, course_name: 'a\u0000b' } },
    { color: { ...COLOR, bg: 'url(https://example.com)' } }, { selectedSections: { gym: 'G01' } }, { semesterId: 'nope' },
  ]) assert.equal((await save(ann, wrong)).code, 'INVALID_COURSE', JSON.stringify(wrong))
  assert.equal((await save(ann, { semesterId: crypto.randomUUID() })).code, 'UNKNOWN_SEMESTER')
  assert.equal((await save(ann, { parseId: crypto.randomUUID() })).status, 201) // an expired parse is no reason to lose the course
  assert.equal((await save(ann, { data: { ...DATA, late_policy: 'x'.repeat(400_000) } })).status, 413)
  const { id } = (await save(ann)).json.course
  assert.equal((await call('PATCH', `/courses/${id}`, ann, { user_id: 'x' })).code, 'INVALID_COURSE')
  assert.equal((await call('PATCH', '/courses/not-an-id', ann, { scores: {} })).status, 404)
})

test('at most 20 courses per semester, even when sent at once', async () => {
  const results = await Promise.all(Array.from({ length: 23 }, () => save(ann)))
  assert.equal(results.filter(r => r.status === 201).length, 20)
  assert.equal(results.filter(r => r.code === 'TOO_MANY_COURSES').length, 3)
})
