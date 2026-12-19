// Parse outlines with Claude, score them against ground truth, measure cost.
// Usage (from server/):
//   node --env-file=.env spikes/parse.mjs                 all outlines
//   node --env-file=.env spikes/parse.mjs ENSF338 MATH271 only these
//   node spikes/parse.mjs --rescore                       re-score the latest saved outputs, no API calls
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import Anthropic from '@anthropic-ai/sdk'
import { adapt, compare, buildPdfMap, gtId, pdfText } from '../../courseiq/test/runner.mjs'
import { GROUND_TRUTHS } from '../../courseiq/test/ground_truth.mjs'
import { PROMPT } from './prompt.mjs'

const MODEL = 'claude-haiku-5-5'
const option = (name, fallback) => process.argv.find(a => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback
const EFFORT = option('effort', 'high')
const PARALLEL = 6
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'out', option('run', ''))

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

// "Opens 6 PM" + "available within a 24 hour window": Haiku skips the closing time, so find the length in the PDF text.
// Only for online tests with no closing time, and only if the outline mentions a single window length.
function fillWindows(course, text) {
  const lengths = new Set([...text.matchAll(/\b(\d{1,3})[\s-]*(?:hours?|hrs?)[\s-]+window\b/gi)].map(m => Number(m[1])))
  if (lengths.size !== 1) return course
  const [hours] = lengths
  for (const c of course.grading_components ?? []) for (const child of c.children ?? []) {
    if (child.modality !== 'online' || !/quiz|test|exam|midterm/i.test(`${c.name} ${child.name}`)) continue
    if (!child.open_date || !child.open_time || child.close_time) continue
    const close = new Date(Date.parse(`${child.open_date}T${child.open_time}:00Z`) + hours * 36e5).toISOString()
    if (child.close_date && child.close_date !== close.slice(0, 10)) continue // the outline may print its own closing date
    child.close_date = close.slice(0, 10)
    child.close_time = close.slice(11, 16)
  }
  return course
}

// The outline printed a weight per item but no total
function fillComponentWeights(course) {
  for (const c of course.grading_components ?? [])
    if (c.weight_percent == null && c.counting_system === 'all' && c.children?.length && c.children.every(k => k.weight_percent != null && !k.requires_student_choice))
      c.weight_percent = c.children.reduce((sum, k) => sum + k.weight_percent, 0)
  return course
}

// First Monday of classes. In the app these come from the admin's semester dates.
const WEEK_1 = { 'Fall 2025': '2025-09-01', 'Winter 2026': '2026-01-12', 'Spring 2026': '2026-05-04', 'Summer 2026': '2026-06-29', 'Fall 2026': '2026-08-31' }

const mondayOf = date => {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7)
  return d.toISOString().slice(0, 10)
}

const weekOf = (date, week1) => Math.floor((Date.parse(date) - Date.parse(week1)) / (7 * 864e5)) + 1

// Claude copies "8 labs" and "lowest 2 dropped"; we subtract.
function fillCounts(course) {
  for (const c of course.grading_components ?? []) {
    if (c.counting_system === 'drop_lowest_x' && c.dropped_count != null) {
      if (c.total_count == null) Object.assign(c, { unknown_total: true, total_count: c.dropped_count, counted_count: 0 }) // schema: total_count holds the drop count
      else if (!c.unknown_total) c.counted_count = c.total_count - c.dropped_count
    }
    if (c.counting_system === 'all') c.counted_count ??= c.total_count
  }
  return course
}

// Claude copies any date in a skipped week; the schema stores that week's Monday.
function fillSkippedWeeks(course) {
  for (const child of (course.grading_components ?? []).flatMap(c => c.children ?? []))
    if (child.skip_weeks?.length) child.skip_weeks = [...new Set(child.skip_weeks.map(mondayOf))].sort()
  return course
}

// "Weekly" with no known start would put made-up dates on the calendar: keep the wording as a hint instead.
function dropUnanchoredPatterns(course) {
  for (const child of (course.grading_components ?? []).flatMap(c => c.children ?? [])) {
    if (child.date_source !== 'computed_from_pattern' || child.starts_week != null || child.open_date || child.close_date) continue
    const at = (verb, day, time) => day && `${verb} ${day}${time ? ` ${time}` : ''}`
    child.date_hint ??= [child.frequency, at('opens', child.open_day_of_week, child.open_time), at('due', child.close_day_of_week, child.close_time), 'start not stated'].filter(Boolean).join(', ')
    Object.assign(child, { date_source: 'unknown', open_day_of_week: null, close_day_of_week: null, frequency: null })
  }
  return course
}

// Equal shares and "first lab on DATE" are arithmetic, so code does them.
function fillWeightsAndWeeks(course) {
  const week1 = WEEK_1[course.semester]
  for (const c of course.grading_components ?? []) {
    const share = c.weight_percent / c.counted_count
    for (const child of c.children ?? []) {
      if (child.weight_percent == null && c.equal_weight && c.counted_count > 0 && c.children.length === c.total_count) child.weight_percent = share
      if (week1 && child.date_source === 'computed_from_pattern' && child.starts_week == null && !child.open_date && child.skip_weeks?.length) {
        const skipped = new Set(child.skip_weeks.map(d => weekOf(d, week1)))
        child.starts_week = 1
        while (skipped.has(child.starts_week)) child.starts_week++
      }
      if (week1 && child.date_source === 'computed_from_pattern' && child.starts_week == null && child.open_date)
        child.starts_week = weekOf(child.open_date, week1)
    }
  }
  return course
}

// The outline said "during the lecture": look the time up, but only if exactly one such section meets that day.
function fillClassTimes(course) {
  for (const child of (course.grading_components ?? []).flatMap(c => c.children ?? [])) {
    if (!child.during) continue
    if (child.during === 'lab') child.modality = 'in_person'
    else if (child.date_source === 'explicit' && child.open_date && !child.close_date) child.close_date = child.open_date // a test on one day
    if (child.open_time) continue
    const day = child.open_date ? DAYS[new Date(`${child.open_date}T00:00:00Z`).getUTCDay()] : child.open_day_of_week
    const matches = (course.sections?.[`${child.during}s`] ?? []).filter(s => s.meeting_time && s.meeting_days?.includes(day))
    if (matches.length !== 1) continue
    const [start, end] = matches[0].meeting_time.split('-')
    child.open_time = start
    if (child.open_date && child.close_date === child.open_date && !child.close_time && !child.duration_minutes) child.close_time = end
  }
  return course
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

// With one section per type there is nothing to choose, and a weekly lab's day is the lab section's day.
function fillFromTimetable(course) {
  const sections = course.sections ?? {}
  const labDays = sections.labs?.length === 1 ? sections.labs[0].meeting_days : []
  const noChoice = ['lectures', 'labs', 'tutorials', 'seminars'].every(t => (sections[t]?.length ?? 0) <= 1)
  for (const child of (course.grading_components ?? []).flatMap(c => c.children ?? [])) {
    if (noChoice || (child.date_source === 'explicit' && child.open_date)) child.requires_section_selection = false
    if (child.date_source !== 'computed_from_pattern') continue
    if (/\blabs?\b/i.test(child.name) && labDays.length === 1 && !child.open_day_of_week && !child.close_day_of_week) child.open_day_of_week = labDays[0]
    if (child.due_days_before_next && child.frequency === 'weekly' && child.open_day_of_week && !child.close_day_of_week)
      child.close_day_of_week = DAYS[(DAYS.indexOf(child.open_day_of_week) - child.due_days_before_next + 7) % 7]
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

// UofC usernames stop at 20 characters, and Claude likes to "complete" them. Trust the PDF's own text.
function fixEmails(course, text) {
  const flat = text.replace(/\s/g, '').toLowerCase()
  for (const person of [...(course.instructors ?? []), ...(course.teaching_assistants ?? [])]) {
    let [user, domain] = (person.email ?? '').toLowerCase().split('@')
    // cut off where the PDF wraps the line ("name@ucalgary.")
    if (user && domain !== 'ucalgary.ca' && 'ucalgary.ca'.startsWith(domain ?? '') && flat.includes(`${user}@ucalgary.ca`)) {
      domain = 'ucalgary.ca'
      person.email = `${user}@${domain}`
    }
    const short = `${user.slice(0, 20)}@${domain}`
    if (domain && user.length > 20 && !flat.includes(`${user}@${domain}`) && flat.includes(short)) person.email = short
  }
  return course
}

// Some outlines leave the F row out of the scale
function addF(course) {
  const scale = course.grade_scale ?? []
  if (scale.length && !scale.some(g => g.letter === 'F')) scale.push({ letter: 'F', min: 0, max: Math.min(...scale.map(g => g.min)) })
  return course
}

// Outlines sometimes list ungraded practice work
function dropUngraded(course) {
  course.grading_components = course.grading_components?.filter(c => c.weight_percent !== 0)
  return course
}

// Everything that is arithmetic or a lookup, after Claude has read the outline
const complete = course => [dropUngraded, addF, fillComponentWeights, fillCounts, fillSkippedWeeks, fillClassTimes, fillEndTimes, fillRelativeDueDates, fillFromTimetable, fillWeightsAndWeeks, dropUnanchoredPatterns].reduce((c, fill) => fill(c), course)

function score(gt, text, pdf) {
  const course = JSON.parse(text.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, ''))
  return compare(adapt(fillWindows(fixEmails(complete(course), pdf), pdf)), gt)
}

const results = new Map()
async function run(client, pdfs, gt) {
  const id = gtId(gt)
  let r = {}
  try {
    if (rescore) r.text = fs.readFileSync(path.join(OUT, `${id}.txt`), 'utf8')
    else if (!pdfs[id]) throw new Error('PDF not found')
    else r = await parse(client, id, pdfs[id])
    if (!r.error) r = { ...r, ...score(gt, r.text, await pdfText(pdfs[id])) }
  } catch (e) {
    r.error = e.message
  }
  results.set(id, r)
}

const client = rescore ? null : new Anthropic()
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
  total += r.cost ?? 0
  const stats = r.cost === undefined ? '' : ` | $${r.cost.toFixed(4)} ${r.seconds.toFixed(0)}s cache_read=${r.usage.cache_read_input_tokens} out=${r.usage.output_tokens}`
  console.log(`\n${id}: ${r.error ? `ERROR ${r.error}` : `${r.failures.length} mismatches, ${r.warnings.length} warnings`}${stats}`)
  for (const x of r.failures ?? []) console.log(`  ${x.field}: key ${short(x.expected)} | got ${short(x.actual)}`)
}
const ok = [...results.values()].filter(r => r.failures?.length === 0).length
console.log(`\nPerfect: ${ok}/${tests.length} | total cost: US$${total.toFixed(4)}`)
