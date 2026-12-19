import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, beforeEach, test } from 'node:test'
import { createApp } from '../src/app.ts'
import { createPool, migrate } from '../src/db.ts'

const pool = createPool('postgres://courseiq@127.0.0.1:5433/courseiq_test')
const EMAIL = 'test.student@ucalgary.ca'
const sent: { email: string; code: string }[] = []
let emailWorks = true
let base = ''
let close = () => {}

before(async () => { await migrate(pool) })
beforeEach(async () => {
  close()
  await pool.query('TRUNCATE users, login_codes, sessions CASCADE')
  sent.length = 0
  emailWorks = true
  const app = createApp({
    pool, codePepper: 'test-pepper', adminEmails: ['boss@ucalgary.ca'], allowedOrigins: ['https://courseiq.ca'], trustProxy: false,
    monthlyCapUsd: 0, readOutline: async () => { throw new Error('not used here') },
    sendLoginCode: async (email, code) => { if (!emailWorks) throw new Error('email down (expected in this test)'); sent.push({ email, code }) },
  })
  const server = app.listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`
  close = () => { server.close(); server.closeAllConnections() }
})
after(async () => { close(); await pool.end() })

async function call(path: string, options: { body?: unknown; token?: string } = {}) {
  const res = await fetch(base + path, {
    method: options.body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', ...(options.token && { Authorization: `Bearer ${options.token}` }) },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
  const json = await res.json() as any
  return { status: res.status, json, code: json.error?.code as string | undefined }
}
const requestCode = (email = EMAIL) => call('/auth/request-code', { body: { email } })
const verify = (code: string, email = EMAIL) => call('/auth/verify-code', { body: { email, code } })
const ageCodes = (time: string) => pool.query('UPDATE login_codes SET created_at = created_at - $1::interval, expires_at = expires_at - $1::interval', [time])
const wrong = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, '0')
async function login(email = EMAIL) {
  await requestCode(email)
  const { json } = await verify(sent.at(-1)!.code, email)
  return json.token as string
}

test('email → code → logged in, and /me shows the email', async () => {
  assert.equal((await requestCode('  Test.Student@UCalgary.ca ')).status, 200)
  assert.equal(sent[0].email, EMAIL)
  assert.match(sent[0].code, /^\d{6}$/)
  const { status, json } = await verify(sent[0].code)
  assert.equal(status, 200)
  assert.equal(json.user.role, 'student')
  assert.deepEqual((await call('/me', { token: json.token })).json.user, json.user)
  assert.equal(json.user.email, EMAIL)
})

test('only real @ucalgary.ca addresses get a code', async () => {
  for (const email of ['a@gmail.com', 'a@ucalgary.ca.evil.com', 'a@evil.com@ucalgary.ca', 'a+1@ucalgary.ca', 'a@sub.ucalgary.ca', 'a@ucalgary.ca\nb@evil.com', '', 5, null, ['a@ucalgary.ca']])
    assert.equal((await call('/auth/request-code', { body: { email } })).code, 'NOT_UCALGARY_EMAIL', String(email))
  assert.equal(sent.length, 0)
})

test('no token, a made-up token or an expired session gets 401', async () => {
  assert.equal((await call('/me')).status, 401)
  assert.equal((await call('/me', { token: 'x'.repeat(43) })).status, 401)
  const token = await login()
  await pool.query(`UPDATE sessions SET expires_at = now() - interval '1 second'`)
  assert.equal((await call('/me', { token })).status, 401)
})

test('after 5 wrong codes even the right one is refused', async () => {
  await requestCode()
  const { code } = sent[0]
  for (let i = 0; i < 5; i++) assert.equal((await verify(wrong(code))).code, 'CODE_INVALID')
  assert.equal((await verify(code)).code, 'TOO_MANY_ATTEMPTS')
})

test('the right code still works on the 5th try', async () => {
  await requestCode()
  for (let i = 0; i < 4; i++) await verify(wrong(sent[0].code))
  assert.equal((await verify(sent[0].code)).status, 200)
})

test('a code works once, even when sent many times at the same moment', async () => {
  await requestCode()
  const results = await Promise.all(Array.from({ length: 5 }, () => verify(sent[0].code)))
  assert.equal(results.filter(r => r.status === 200).length, 1)
  assert.equal((await verify(sent[0].code)).code, 'CODE_INVALID')
  assert.equal((await pool.query('SELECT 1 FROM sessions')).rowCount, 1)
})

test('parallel guesses get no more than 5 tries', async () => {
  await requestCode()
  const results = await Promise.all(Array.from({ length: 12 }, () => verify(wrong(sent[0].code))))
  assert.equal(results.filter(r => r.code === 'CODE_INVALID').length, 5)
})

test('expired, replaced and other people\'s codes are refused', async () => {
  await requestCode()
  assert.equal((await verify(sent[0].code, 'someone.else@ucalgary.ca')).code, 'CODE_INVALID')
  await ageCodes('11 minutes')
  assert.equal((await verify(sent[0].code)).code, 'CODE_INVALID')
  await requestCode()
  await ageCodes('2 minutes')
  await requestCode()
  if (sent[1].code !== sent[2].code) assert.equal((await verify(sent[1].code)).code, 'CODE_INVALID')
  assert.equal((await verify(sent[2].code)).status, 200)
})

test('one code a minute, five an hour, also when requested in parallel', async () => {
  const burst = await Promise.all(Array.from({ length: 6 }, () => requestCode()))
  assert.equal(burst.filter(r => r.status === 200).length, 1)
  const blocked = burst.find(r => r.status === 429)!
  assert.ok(blocked.json.error.retryAfterSeconds > 50 && blocked.json.error.retryAfterSeconds <= 60)
  for (let i = 0; i < 4; i++) { await ageCodes('2 minutes'); assert.equal((await requestCode()).status, 200) }
  await ageCodes('2 minutes')
  const sixth = await requestCode()
  assert.equal(sixth.code, 'RATE_LIMITED')
  assert.ok(sixth.json.error.retryAfterSeconds > 60)
  await ageCodes('1 hour')
  assert.equal((await requestCode()).status, 200)
})

test('one network can request 20 codes an hour and try 30', async () => {
  const codes = await Promise.all(Array.from({ length: 21 }, (_, i) => requestCode(`student${i}@ucalgary.ca`)))
  assert.equal(codes.filter(r => r.status === 200).length, 20)
  const tries = await Promise.all(Array.from({ length: 31 }, () => verify('000000', 'nobody@ucalgary.ca')))
  assert.equal(tries.filter(r => r.status === 429).length, 1)
})

test('logout ends one session, logout-all ends every session', async () => {
  const phone = await login()
  await ageCodes('2 minutes')
  const laptop = await login()
  await ageCodes('2 minutes')
  const tablet = await login()
  await call('/auth/logout', { body: {}, token: phone })
  assert.equal((await call('/me', { token: phone })).status, 401)
  assert.equal((await call('/me', { token: laptop })).status, 200)
  await call('/auth/logout-all', { body: {}, token: laptop })
  assert.equal((await call('/me', { token: laptop })).status, 401)
  assert.equal((await call('/me', { token: tablet })).status, 401)
})

test('a disabled account is locked out right away and cannot log in again', async () => {
  const token = await login()
  await pool.query('UPDATE users SET is_disabled = true')
  assert.equal((await call('/me', { token })).code, 'ACCOUNT_DISABLED')
  await ageCodes('2 minutes')
  await requestCode()
  assert.equal((await verify(sent.at(-1)!.code)).code, 'ACCOUNT_DISABLED')
})

test('using the app pushes the 90 days forward', async () => {
  const token = await login()
  await pool.query(`UPDATE sessions SET last_used_at = now() - interval '2 days', expires_at = now() + interval '1 day'`)
  await call('/me', { token })
  const { rows: [s] } = await pool.query('SELECT extract(day FROM expires_at - now())::int AS days FROM sessions')
  assert.ok(s.days >= 89)
})

test('only listed emails become admin', async () => {
  const token = await login('boss@ucalgary.ca')
  assert.equal((await call('/me', { token })).json.user.role, 'admin')
})

test('codes and tokens are never stored as plain text', async () => {
  const token = await login()
  const { rows } = await pool.query('SELECT l.code_hash, s.token_hash FROM login_codes l, sessions s')
  assert.ok(!rows[0].code_hash.includes(sent[0].code))
  assert.notEqual(rows[0].token_hash, token)
})

test('if the email fails, the user is told and can retry at once', async () => {
  emailWorks = false
  assert.equal((await requestCode()).code, 'EMAIL_FAILED')
  emailWorks = true
  assert.equal((await requestCode()).status, 200)
})

test('bad requests get a clean error, and only our website is allowed by CORS', async () => {
  const bad = await fetch(`${base}/auth/request-code`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{oops' })
  assert.equal(bad.status, 400)
  assert.equal((await call('/auth/verify-code', { body: {} })).code, 'NOT_UCALGARY_EMAIL')
  assert.equal((await call('/nope')).code, 'NOT_FOUND')
  const origin = async (o: string) => (await fetch(`${base}/health`, { headers: { Origin: o } })).headers.get('access-control-allow-origin')
  assert.equal(await origin('https://courseiq.ca'), 'https://courseiq.ca')
  assert.equal(await origin('https://evil.com'), null)
})
