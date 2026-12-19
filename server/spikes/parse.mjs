// Parse outlines with Claude, score them against ground truth, measure cost.
// Usage (from server/):
//   node --env-file=.env spikes/parse.mjs                 all outlines
//   node --env-file=.env spikes/parse.mjs ENSF338 MATH271 only these
//   node spikes/parse.mjs --rescore                       re-score the latest saved outputs, no API calls
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { adapt, compare, buildPdfMap, gtId } from '../../courseiq/test/runner.mjs'
import { GROUND_TRUTHS } from '../../courseiq/test/ground_truth.mjs'
import { createOutlineReader } from '../src/parse/claude.ts'
import { complete, usualWeek1 } from '../src/parse/complete.ts'
import { inspectPdf } from '../src/parse/pdf.ts'
import { readCourse } from '../src/parse/schema.ts'

const option = (name, fallback) => process.argv.find(a => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback
const PARALLEL = 6
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'out', option('run', ''))

const rescore = process.argv.includes('--rescore')
const wanted = process.argv.slice(2).filter(a => !a.startsWith('--'))
const tests = GROUND_TRUTHS.filter(g => wanted.length === 0 || wanted.includes(gtId(g)))

async function parse(read, id, pdf) {
  const started = Date.now()
  const r = await read(pdf)
  fs.mkdirSync(OUT, { recursive: true })
  fs.writeFileSync(path.join(OUT, `${id}.txt`), r.raw)
  return { ...r, seconds: (Date.now() - started) / 1000, error: r.stopReason === 'end_turn' ? undefined : `stopped: ${r.stopReason}` }
}

function score(gt, raw, text) {
  const course = readCourse(raw)
  return compare(adapt(complete(course, text, usualWeek1(course.semester))), gt)
}

const results = new Map()
async function run(client, pdfs, gt) {
  const id = gtId(gt)
  let r = {}
  try {
    if (rescore) r.raw = fs.readFileSync(path.join(OUT, `${id}.txt`), 'utf8')
    else if (!pdfs[id]) throw new Error('PDF not found')
    else r = await parse(client, id, fs.readFileSync(pdfs[id]))
    if (!r.error) r = { ...r, ...score(gt, r.raw, (await inspectPdf(fs.readFileSync(pdfs[id]))).text) }
  } catch (e) {
    r.error = e.message
  }
  results.set(id, r)
}

const client = rescore ? null : createOutlineReader(process.env.ANTHROPIC_API_KEY)
const pdfs = await buildPdfMap()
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
  total += r.costUsd ?? 0
  const stats = r.costUsd === undefined ? '' : ` | $${r.costUsd.toFixed(4)} ${r.seconds.toFixed(0)}s cache_read=${r.cacheReadTokens} out=${r.outputTokens}`
  console.log(`\n${id}: ${r.error ? `ERROR ${r.error}` : `${r.failures.length} mismatches, ${r.warnings.length} warnings`}${stats}`)
  for (const x of r.failures ?? []) console.log(`  ${x.field}: key ${short(x.expected)} | got ${short(x.actual)}`)
}
const ok = [...results.values()].filter(r => r.failures?.length === 0).length
console.log(`\nPerfect: ${ok}/${tests.length} | total cost: US$${total.toFixed(4)}`)
