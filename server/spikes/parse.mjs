// Parse outlines with Claude, score them against ground truth, measure cost.
// Usage (from server/):
//   node --env-file=.env spikes/parse.mjs                 all 12 outlines
//   node --env-file=.env spikes/parse.mjs ENSF338 MATH271 only these
//   node spikes/parse.mjs --rescore                       re-score the latest saved outputs, no API calls
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import Anthropic from '@anthropic-ai/sdk'
import { adapt, compare, buildPdfMap, gtId } from '../../courseiq/test/runner.mjs'
import { GROUND_TRUTHS } from '../../courseiq/test/ground_truth.mjs'
import { PROMPT } from './prompt.mjs'

const MODEL = 'claude-haiku-5-5'
const EFFORT = 'medium'
const PARALLEL = 6
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'out')

const rescore = process.argv.includes('--rescore')
const wanted = process.argv.slice(2).filter(a => !a.startsWith('--'))
const tests = GROUND_TRUTHS.filter(g => wanted.length === 0 || wanted.includes(gtId(g)))

// Claude copies the stated length; we do the arithmetic.
function fillEndTimes(course) {
  for (const child of (course.grading_components ?? []).flatMap(c => c.children ?? [])) {
    if (!child.open_date || !child.open_time || child.close_time || !child.duration_minutes || child.modality === 'online') continue
    const [h, m] = child.open_time.split(':').map(Number)
    const end = h * 60 + m + child.duration_minutes
    if (end >= 24 * 60) continue
    child.close_date = child.open_date
    child.close_time = `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`
  }
  return course
}

// "Due the day before the next one": Claude reports the rule, we work out the date.
function fillRelativeDueDates(course) {
  for (const { children = [] } of course.grading_components ?? []) {
    children?.forEach((child, i) => {
      const next = children[i + 1]?.open_date
      if (!child.due_days_before_next || child.close_date || !next) return
      const d = new Date(`${next}T00:00:00Z`)
      d.setUTCDate(d.getUTCDate() - child.due_days_before_next)
      child.close_date = d.toISOString().slice(0, 10)
    })
  }
  return course
}

// Haiku 5.5 costs more above 100K prompt tokens
function costOf(u) {
  const read = u.cache_read_input_tokens ?? 0
  const write = u.cache_creation_input_tokens ?? 0
  const [inRate, outRate] = u.input_tokens + read + write > 100_000 ? [0.5, 2.5] : [0.1, 0.5]
  return (u.input_tokens * inRate + write * inRate * 1.25 + read * inRate * 0.1 + u.output_tokens * outRate) / 1e6
}

async function parse(client, id, pdfPath) {
  const started = Date.now()
  const message = await client.messages.stream({
    model: MODEL,
    max_tokens: 32000,
    output_config: { effort: EFFORT },
    system: [{ type: 'text', text: PROMPT, cache_control: { type: 'ephemeral' } }],
    messages: [{
      role: 'user',
      content: [
        { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: fs.readFileSync(pdfPath).toString('base64') } },
        { type: 'text', text: 'Extract this course outline.' },
      ],
    }],
  }).finalMessage()
  const stats = { cost: costOf(message.usage), seconds: (Date.now() - started) / 1000, usage: message.usage, stop: message.stop_reason }
  const text = message.content.filter(b => b.type === 'text').map(b => b.text).join('')
  fs.mkdirSync(OUT, { recursive: true })
  fs.writeFileSync(path.join(OUT, `${id}.txt`), text)
  if (message.stop_reason !== 'end_turn') return { ...stats, error: `stopped: ${message.stop_reason}` }
  return { ...stats, text }
}

function score(gt, text) {
  const course = JSON.parse(text.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, ''))
  return compare(adapt(fillRelativeDueDates(fillEndTimes(course))), gt)
}

const results = new Map()
async function run(client, pdfs, gt) {
  const id = gtId(gt)
  let r = {}
  try {
    if (rescore) r.text = fs.readFileSync(path.join(OUT, `${id}.txt`), 'utf8')
    else if (!pdfs[id]) throw new Error('PDF not found')
    else r = await parse(client, id, pdfs[id])
    if (!r.error) r = { ...r, ...score(gt, r.text) }
  } catch (e) {
    r.error = e.message
  }
  results.set(id, r)
}

const client = rescore ? null : new Anthropic()
const pdfs = rescore ? {} : await buildPdfMap()
const queue = [...tests]
if (!rescore) await run(client, pdfs, queue.shift()) // first call alone, so the rest can reuse its prompt cache
await Promise.all(Array.from({ length: PARALLEL }, async () => {
  while (queue.length) await run(client, pdfs, queue.shift())
}))

const short = v => { const s = JSON.stringify(v) ?? 'undefined'; return s.length > 110 ? s.slice(0, 110) + '…' : s }
let total = 0
for (const gt of tests) {
  const id = gtId(gt)
  const r = results.get(id)
  total += r.cost ?? 0
  const stats = r.cost === undefined ? '' : ` | $${r.cost.toFixed(4)} ${r.seconds.toFixed(0)}s cache_read=${r.usage.cache_read_input_tokens} out=${r.usage.output_tokens}`
  console.log(`\n${id}: ${r.error ? `ERROR ${r.error}` : `${r.failures.length} mismatches, ${r.warnings.length} warnings`}${stats}`)
  for (const x of r.failures ?? []) console.log(`  ${x.field}: key ${short(x.expected)} | got ${short(x.actual)}`)
}
const ok = [...results.values()].filter(r => r.failures?.length === 0).length
console.log(`\nPerfect: ${ok}/${tests.length} | total cost: US$${total.toFixed(4)}`)
