import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import fs from 'node:fs'
const require = createRequire(import.meta.url)
const pdfParse = require('pdf-parse')

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const OUTLINES = path.join(__dirname, 'outlines')

async function debug(filename, label) {
  const buf = fs.readFileSync(path.join(OUTLINES, filename))
  const data = await pdfParse(buf)
  const text = data.text

  const start = text.search(/\b(?:instructor|course\s+coordinator|course\s+instructor|course\s+contact|contact\s+information)\b/i)
  if (start === -1) { console.log(label + ': no instructor heading found'); return }

  const rest = text.slice(start)
  const end = rest.search(/\b(?:teaching\s+assistant|seminar\s+instructor|course\s+description|learning\s+outcome)\b/i)
  let sectionText = rest.slice(0, end === -1 ? 800 : Math.min(end, 800))

  console.log('=== ' + label + ' RAW ===')
  console.log(JSON.stringify(sectionText))
  console.log()

  // Apply fixes in order
  sectionText = sectionText.replace(
    /([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+)\n([a-zA-Z0-9.\-]*\.[a-zA-Z]{2,})/g, '$1$2')
  sectionText = sectionText.replace(
    /([a-z][a-z0-9._%+\-]{2,})\n([a-z0-9._%+\-]*@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/g, '$1$2')
  sectionText = sectionText.replace(/([A-Z][a-z'.\-]+)([A-Z][a-z'.\-]+)/g, '$1 $2')
  sectionText = sectionText.replace(
    /([A-Z][a-z'.\-]+)([a-z][a-z0-9._%+\-]{2,}@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/g, '$1 $2')
  sectionText = sectionText.replace(/(@[a-zA-Z0-9.\-]+\.[a-z]{2,3})([A-Z][a-z'.\-]+)/g, '$1\n$2')

  console.log('=== ' + label + ' AFTER FIXES ===')
  console.log(JSON.stringify(sectionText))
  console.log()

  // Check what emails are found
  const emailRe = /([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/g
  let em
  const emails = []
  while ((em = emailRe.exec(sectionText)) !== null) emails.push(em[1])
  console.log(label + ' emails found:', emails)
  console.log()
}

// Import extractPeople logic directly
import { fileURLToPath as _ftu } from 'node:url'
const normEmail2 = e => (!e || e.trim() === '' ? null : e.toLowerCase().replace(/\s+/g,' ').trim())

async function debugPeople(filename, label) {
  const buf = fs.readFileSync(path.join(OUTLINES, filename))
  const data = await pdfParse(buf)
  const rawText = data.text

  // Try numbered section first (Schulich)
  let start = rawText.search(/\d+\.\s*Course\s+Instructors?\b/i)
  if (start === -1) start = rawText.search(/\b(?:instructor|course\s+coordinator)\b/i)
  if (start === -1) { console.log(label + ': no instructor heading'); return }
  const rest = rawText.slice(start)
  const end = rest.search(/\b(?:teaching\s+assistant|seminar\s+instructor|course\s+description|learning\s+outcome)\b/i)
  let sectionText = rest.slice(0, end === -1 ? 5000 : Math.min(end, 5000))

  // Apply all preprocessing
  sectionText = sectionText.replace(/([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+)\n([a-zA-Z0-9.\-]*\.[a-zA-Z]{2,})/g, '$1$2')
  sectionText = sectionText.replace(/([a-z][a-z0-9._%+\-]{2,})\n([a-z0-9._%+\-]*@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/g, '$1$2')
  sectionText = sectionText.replace(/([A-Z][a-z'.\-]+)([A-Z][a-z'.\-]+)/g, '$1 $2')
  sectionText = sectionText.replace(/(?<=\s)([A-Z][a-z'.\-]+)([a-z][a-z0-9._%+\-]{2,}@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/g, '$1 $2')
  sectionText = sectionText.replace(/(@[a-zA-Z0-9.\-]+\.[a-z]{2,3})([A-Z][a-z'.\-]+)/g, '$1\n$2')

  // Strategy 0
  const tableRowRe = /([A-Z][a-zA-Z.'\-]+(?:\s+[A-Z][a-zA-Z.'\-]+)+)\s+([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/g
  const people = []
  let tr
  while ((tr = tableRowRe.exec(sectionText)) !== null) {
    const n = tr[1].trim()
    const e = normEmail2(tr[2])
    if (!people.some(p => p.name.toLowerCase() === n.toLowerCase())) people.push({name:n, email:e})
  }

  console.log(`=== ${label} found (Strategy 0): ===`)
  for (const p of people) console.log('  ', p.name, '→', p.email)
  console.log()
}

await debugPeople('ENEL353-FALL2025-CourseOutline.pdf', 'ENEL353')
await debugPeople('ENDG 319 (Fall 2025) - Course Outline -Kibrria, Kwok Approved - Copy.pdf', 'ENDG319')
await debugPeople('ENSF380-WINTER2026-CourseOutline.pdf', 'ENSF380')
await debugPeople('ENSF381-WINTER2026-CourseOutline.pdf', 'ENSF381')
await debugPeople('ENGG 481 (Fall 2025) - Course Outline - Burgart - Approved.pdf', 'ENGG481')
