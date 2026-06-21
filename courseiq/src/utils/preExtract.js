// Regex-based extraction that runs alongside the Groq parse, on the raw PDF text.
// Ported from test/runner.mjs (preExtract / extractCourseHeader / extractGradeScale /
// extractPeople) — these copy verbatim text from the source, so they cannot introduce
// the reformatting/truncation errors an LLM sometimes does. Costs zero Groq tokens.

export const norm      = s => (s == null ? null : String(s).toLowerCase().replace(/\s+/g, ' ').trim())
export const normEmail = e => (!e || norm(e) === 'tba' || e.trim() === '' ? null : norm(e))

export function nameSim(a, b) {
  const words = s => new Set(
    s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length > 2)
  )
  const wa = words(a), wb = words(b)
  const inter = [...wa].filter(w => wb.has(w)).length
  const union = new Set([...wa, ...wb]).size
  return union === 0 ? 0 : inter / union
}

export function extractCourseHeader(text) {
  // 2000 chars: Schulich outlines bury the course code past the 250-char mark
  const header = text.slice(0, 2000)

  // 4-letter minimum excludes 2-3 letter false positives (MS, ICT, MSC…).
  // Negative lookahead (?![A-Z\d]) additionally rejects room codes like "ICT 352A"
  // where digits are followed by a letter. All UofC dept codes are 4+ letters.
  const codeMatch = header.match(/\b([A-Z]{4,5})\s+(\d{3})(?![A-Z\d])/)
  const courseCode = codeMatch ? `${codeMatch[1]} ${codeMatch[2]}` : null

  // Semester: "Season YYYY"
  const semRaw = text.slice(0, 2000).match(/\b(Winter|Spring|Summer|Fall)\s+(20\d{2})\b/i)
  const semester = semRaw
    ? `${semRaw[1][0].toUpperCase()}${semRaw[1].slice(1).toLowerCase()} ${semRaw[2]}`
    : null

  // Course name: text immediately after the course code on the same line, or the
  // next non-empty line — strip common boilerplate patterns afterwards.
  let courseName = null
  if (codeMatch) {
    const afterCode = text.slice(codeMatch.index + codeMatch[0].length, codeMatch.index + codeMatch[0].length + 400)
    // Same-line suffix — two variants:
    //   "ENSF 338 - Practical Data Structures and Algorithms"  (dash/space before name)
    //   "COMS 363 (L02 L03 L04): Professional and Technical Communication"  (colon after section codes)
    // Use [^\n] to stay on a single line and avoid capturing subsequent description text.
    const sameLine = afterCode.match(/^[^\n:]*:\s*([A-Za-z][^\n]{10,})/) ||
                     afterCode.match(/^[\s\-–]+([A-Za-z][^\n]{10,})/)
    // Next-line title (Schulich format: CODE\nName\n)
    const nextLine = afterCode.match(/\n\s*([A-Z][A-Za-z,\s&]{10,})\s*(?:\n|$)/)
    const raw = (sameLine || nextLine)?.[1]?.trim().replace(/\s+/g, ' ') ?? null
    if (raw) {
      // Strip trailing semester label: "DISCRETE MATHEMATICS - WINTER 2026" → "DISCRETE MATHEMATICS"
      const cleaned = raw.replace(/\s*[-–]\s*(?:Winter|Spring|Summer|Fall)\s+\d{4}.*/i, '').trim()
      // Convert all-caps titles to title case (PDF renders some headers in all-caps)
      const normalised = cleaned === cleaned.toUpperCase()
        ? cleaned.toLowerCase().replace(/\b\w/g, c => c.toUpperCase())
        : cleaned
      // Reject if it looks like a boilerplate sentence (too many lowercase function words)
      const words = normalised.split(' ')
      const capsWords = words.filter(w => /^[A-Z]/.test(w)).length
      if (capsWords >= Math.ceil(words.length * 0.5) && words.length <= 12)
        courseName = normalised
    }
  }

  return { course_code: courseCode, course_name: courseName, semester }
}

export function extractGradeScale(text) {
  // Use LAST heading match — grade scale table is near end; first match often hits a sentence.
  // Exclude "final grade determination" — that phrase heads the grading-weights section, not the letter table.
  let secIdx = -1
  const headingRe = /\b(?:grade\s+scale|letter\s+grade|grading\s+scale|percentage\s+grade)\b/gi
  let hm
  while ((hm = headingRe.exec(text)) !== null) secIdx = hm.index
  // 3000 before + 5000 after: top grades (A+, A) sometimes appear before the heading
  const searchText = secIdx !== -1 ? text.slice(Math.max(0, secIdx - 3000), secIdx + 5000) : text

  const inRange = v => typeof v === 'number' && v >= 0 && v <= 100

  // ── Format 1: letter first  "A+  96 - 100"  (also handles "A - " spaced modifier) ──
  const f1 = []
  const re1 = /(A\s*[+-]?|B\s*[+-]?|C\s*[+-]?|D\s*[+]?|F)(?=[^A-Za-z])[\s:]+(\d{1,3}(?:\.\d{1,2})?)\s*[-–—]\s*(\d{1,3}(?:\.\d{1,2})?)/g
  let m
  while ((m = re1.exec(searchText)) !== null) {
    const a = parseFloat(m[2]), b = parseFloat(m[3])
    if (inRange(a) && inRange(b)) f1.push({ letter: m[1].replace(/\s/g, '').toUpperCase(), min: Math.min(a, b), max: Math.max(a, b) })
  }

  // ── Format 2: range first  "96-100  A+" ───────────────────────────────────
  const f2 = []
  const re2 = /\b(\d{1,3}(?:\.\d{1,2})?)\s*[-–—]\s*(\d{1,3}(?:\.\d{1,2})?)\s+(A[+-]?|B[+-]?|C[+-]?|D[+]?|F)(?=[^A-Za-z])/g
  while ((m = re2.exec(searchText)) !== null) {
    const a = parseFloat(m[1]), b = parseFloat(m[2])
    if (inRange(a) && inRange(b)) f2.push({ letter: m[3].toUpperCase(), min: Math.min(a, b), max: Math.max(a, b) })
  }

  // ── Format 6: "B80.0%85.0%" — letter immediately followed by lower%upper% ──
  // PDF column-merge format: each row collapses to "LETTER(min%)(max%)"
  const f6 = []
  const re6 = /(A[+-]?|B[+-]?|C[+-]?|D[+]?|F)\s*([\d.]+)%\s*([\d.]+)%/g
  while ((m = re6.exec(searchText)) !== null) {
    const a = parseFloat(m[2]), b = parseFloat(m[3])
    if (inRange(a) && inRange(b)) f6.push({ letter: m[1].toUpperCase(), min: Math.min(a, b), max: Math.max(a, b) })
  }

  // ── Format 3: "A+ T ≥ 96.0%" — letter then T >= threshold ─────────────────
  const thr3 = []
  const re3 = /(A[+-]?|B[+-]?|C[+-]?|D[+]?|F)\s+T\s*[≥>=]+\s*([\d.]+)%?/g
  while ((m = re3.exec(searchText)) !== null) {
    const v = parseFloat(m[2])
    if (inRange(v)) thr3.push({ letter: m[1].toUpperCase(), threshold: v })
  }

  // ── Format 4: "95.0% ≤ T < 98.0%" — Schulich lower-bound format ──────────
  // Lower bound is the threshold for that grade. F is "T < X" (no lower bound).
  const thr4a = []
  const re4 = /([\d.]+)%\s*[≤<]=?\s*T\s*[<≤]\s*([\d.]+)%/g
  while ((m = re4.exec(searchText)) !== null) {
    const lineStart = searchText.lastIndexOf('\n', m.index) + 1
    const lineText  = searchText.slice(lineStart, m.index + m[0].length)
    const ltMatch   = lineText.match(/(A[+-]?|B[+-]?|C[+-]?|D[+]?)(?=\s)/)
    if (ltMatch) {
      const v = parseFloat(m[1])
      if (inRange(v)) thr4a.push({ letter: ltMatch[1].toUpperCase(), threshold: v })
    }
  }
  const fLine = searchText.match(/\bF\b[^\n]*T\s*<\s*([\d.]+)%/) ||
                searchText.match(/T\s*<\s*([\d.]+)%[^\n]*\bF\b/)
  if (fLine) {
    const v = parseFloat(fLine[1])
    if (inRange(v)) thr4a.push({ letter: 'F', threshold: 0, maxOverride: v })
  }

  // ── Format 5: PDF-collapsed two-row table (formerly Format 4) ─────────────
  // e.g. one line: "Letter GradeA+AA-B+BB-C+CC-D+D"
  //      then 1-6 lines later: "9590858075706560555045"
  const thr5 = []
  const splitNumSeq = (str, count) => {
    if (str.length === count * 2) {
      const r = Array.from({length: count}, (_, i) => parseInt(str.slice(i*2, i*2+2)))
      if (r.every(n => inRange(n))) return r
    }
    const r = []; let pos = 0
    while (r.length < count && pos < str.length) {
      const v3 = pos+3 <= str.length ? parseInt(str.slice(pos, pos+3)) : null
      const v2 = pos+2 <= str.length ? parseInt(str.slice(pos, pos+2)) : null
      if (v3 !== null && v3 <= 100 && str.slice(pos, pos+3).length === 3 && v3 >= 100) { r.push(v3); pos += 3 }
      else if (v2 !== null && inRange(v2)) { r.push(v2); pos += 2 }
      else break
    }
    return r.length === count ? r : null
  }
  const LTOK_RE = /A\+|A-|A|B\+|B-|B|C\+|C-|C|D\+|D|F/g
  const lns = searchText.split('\n')
  outer: for (let i = 0; i < lns.length; i++) {
    const compact = lns[i].replace(/\s+/g, '')
    const lms = [...compact.matchAll(new RegExp(LTOK_RE.source, 'g'))]
    if (lms.length < 8) continue
    for (let j = i+1; j < Math.min(i+7, lns.length); j++) {
      const numStr = lns[j].replace(/\D/g, '')  // keep only digits; handles "Minimum % Required 95 % 90 %..."
      if (numStr.length < 10) continue
      const letters = lms.map(ms => ms[0].toUpperCase())
      const nums = splitNumSeq(numStr, letters.length)
      if (nums && nums.every((n, k) => k === 0 || n < nums[k-1])) {
        for (let k = 0; k < letters.length; k++) thr5.push({letter: letters[k], threshold: nums[k]})
        break outer
      }
    }
  }

  // ── Convert threshold lists → {min, max} ──────────────────────────────────
  const thrToEntries = tlist => {
    if (!tlist.length) return []
    const seen = new Set()
    const sorted = tlist.filter(e => seen.has(e.letter) ? false : !!seen.add(e.letter))
                        .sort((a, b) => b.threshold - a.threshold)
    const step = sorted.every(e => Number.isInteger(e.threshold)) ? 1 : 0.01
    return sorted.map((e, i) => ({
      letter: e.letter,
      min: e.threshold,
      max: e.maxOverride !== undefined
        ? parseFloat((e.maxOverride - step).toFixed(2))
        : i === 0 ? 100 : parseFloat((sorted[i-1].threshold - step).toFixed(2))
    }))
  }
  const f3 = thrToEntries(thr3)
  const f4 = thrToEntries(thr4a)
  const f5 = thrToEntries(thr5)

  // ── Pick candidate with most unique letters ────────────────────────────────
  const dedup = arr => { const s = new Set(); return arr.filter(e => s.has(e.letter) ? false : !!s.add(e.letter)) }
  const f3f4merged = dedup([...f3, ...f4].sort((a, b) => b.min - a.min))
  let best = [dedup(f1), dedup(f2), dedup(f6), f3f4merged, f5].reduce((a, b) => a.length >= b.length ? a : b, [])

  // ── Fill missing grades from single-% entries ────────────────────────────
  // Some PDFs render each grade as "LETTERthreshold%" (one % only). The top grade
  // gets max=100; others infer max from the nearest grade above in best.
  // Handle reversed "T ≥ A+95.0%" (ENSF380) before the general sweep.
  const foundLetters = new Set(best.map(e => e.letter))
  if (!foundLetters.has('A+')) {
    const apT = searchText.match(/T\s*[≥>=]+\s*A\+\s*([\d.]+)%/)
    if (apT) {
      const v = parseFloat(apT[1])
      if (inRange(v)) { best.push({ letter: 'A+', min: v, max: 100 }); foundLetters.add('A+') }
    }
  }
  const reSgl = /(A[+-]?|B[+-]?|C[+-]?|D[+]?|F)\s*([\d.]+)%/g
  let ms
  while ((ms = reSgl.exec(searchText)) !== null) {
    const ltr = ms[1].toUpperCase()
    if (foundLetters.has(ltr)) continue
    if (ltr === 'F') continue  // F handled by auto-inference below
    const v = parseFloat(ms[2])
    if (!inRange(v)) continue
    const above = best.filter(e => e.min > v).sort((a, b) => a.min - b.min)[0]
    const stepSgl = Number.isInteger(above?.min ?? 0) ? 1 : 0.01
    const maxSgl = above ? parseFloat((above.min - stepSgl).toFixed(2)) : 100
    best.push({ letter: ltr, min: v, max: maxSgl })
    foundLetters.add(ltr)
  }

  // ── Normalize exclusive-boundary maxes ────────────────────────────────────
  // Some PDFs store max = next grade's min. Now that all grades (incl. single-%)
  // are in best, detect shared boundaries and subtract the appropriate step.
  if (best.length > 1) {
    const allMins = new Set(best.map(e => e.min))
    for (const e of best) {
      if (e.max !== 100 && allMins.has(e.max)) {
        const normStep = Number.isInteger(e.max) ? 1 : 0.01
        e.max = parseFloat((e.max - normStep).toFixed(2))
      }
    }
  }

  // ── If main window produced nothing, try the 3000 chars BEFORE the heading ──
  // Handles PDFs where the grade table appears on the page before its header
  // (ENDG319 pattern: table data then "Letter GradeTotal Mark (T)" as page header)
  const hasARange = best.some(e => e.letter === 'A+' || e.letter === 'A' || e.letter === 'A-')
  if ((best.length === 0 || !hasARange) && secIdx > 3000) {
    const prevText = text.slice(secIdx - 3000, secIdx)
    const runFormats = (src) => {
      const r1=[],r2=[],r6=[]; let mm
      const rr1 = /\b(A[+-]?|B[+-]?|C[+-]?|D[+]?|F)\b[\s:]+(\d{1,3}(?:\.\d{1,2})?)\s*[-–—]\s*(\d{1,3}(?:\.\d{1,2})?)/g
      while ((mm=rr1.exec(src))!==null){const a=parseFloat(mm[2]),b=parseFloat(mm[3]);if(inRange(a)&&inRange(b))r1.push({letter:mm[1].toUpperCase(),min:Math.min(a,b),max:Math.max(a,b)})}
      const rr2 = /\b(\d{1,3}(?:\.\d{1,2})?)\s*[-–—]\s*(\d{1,3}(?:\.\d{1,2})?)\s+(A[+-]?|B[+-]?|C[+-]?|D[+]?|F)\b/g
      while ((mm=rr2.exec(src))!==null){const a=parseFloat(mm[1]),b=parseFloat(mm[2]);if(inRange(a)&&inRange(b))r2.push({letter:mm[3].toUpperCase(),min:Math.min(a,b),max:Math.max(a,b)})}
      const rr6 = /(A[+-]?|B[+-]?|C[+-]?|D[+]?|F)\s*([\d.]+)%\s*([\d.]+)%/g
      while ((mm=rr6.exec(src))!==null){const a=parseFloat(mm[2]),b=parseFloat(mm[3]);if(inRange(a)&&inRange(b))r6.push({letter:mm[1].toUpperCase(),min:Math.min(a,b),max:Math.max(a,b)})}
      return [dedup(r1),dedup(r2),dedup(r6)].reduce((a,b)=>a.length>=b.length?a:b,[])
    }
    const prevBest = runFormats(prevText)
    if (prevBest.length > best.length) best = prevBest
  }

  // ── Confidence check ───────────────────────────────────────────────────────
  const found = new Set(best.map(e => e.letter))
  if (best.length < 4 || !best.some(e => e.letter === 'A+' || e.letter === 'A' || e.letter === 'A-')) return null

  // ── Append F if absent (catch-all below lowest explicit grade) ─────────────
  if (!found.has('F')) {
    const lowestMin = Math.min(...best.map(e => e.min))
    const step = Number.isInteger(lowestMin) ? 1 : 0.01
    best.push({ letter: 'F', min: 0, max: parseFloat((lowestMin - step).toFixed(2)) })
  }

  return best
}

export function extractPeople(text, type) {
  // Find the relevant section of text
  let sectionText = ''
  if (type === 'ta') {
    // Find the first TA heading that is NOT an empty stub (i.e. not immediately
    // followed by an instructor-section heading within 150 chars). Schulich PDFs
    // sometimes have a tiny "Teaching Assistants" reference cell right before the
    // "4. Course Instructors" table (ENDG319 pattern) — we need to skip that and
    // find the real TA list further in the document.
    const taRe = /\b(?:teaching\s+assistants?|t\.?a\.?\s+information|lab\s+instructors?|course\s+t\.?a\.?s?|seminar\s+instructors?|seminar\s+facilitators?|seminar\s+leaders?|course\s+facilitators?|graduate\s+(?:teaching\s+)?assistants?|graders?)\b/gi
    let start = -1, taM
    while ((taM = taRe.exec(text)) !== null) {
      const snippet = text.slice(taM.index, taM.index + 200)
      const toInstr = snippet.search(/\d+\.\s*course\s+instructor|\bcourse\s+instructor\b/i)
      if (toInstr !== -1 && toInstr < 150) continue  // stub — skip
      start = taM.index
      break
    }
    if (start === -1) return []
    sectionText = text.slice(start, start + 6000)
  } else {
    // Instructor: prefer the numbered "4. Course Instructors" section (Schulich PDFs)
    // so we don't stop at "learning outcomes" which appears before the actual table.
    // Fall back to the first general "Instructor" / "Course Coordinator" heading.
    let start = text.search(/\d+\.\s*Course\s+Instructors?\b/i)
    if (start === -1)
      start = text.search(/\b(?:instructor|course\s+coordinator|course\s+instructor|course\s+contact|contact\s+information)\b/i)
    if (start === -1) return []
    const rest = text.slice(start)
    const end = rest.search(/\b(?:teaching\s+assistants?|seminar\s+instructor|course\s+description|learning\s+outcome)\b/i)
    sectionText = rest.slice(0, end === -1 ? 5000 : Math.min(end, 5000))
  }

  // Reconstruct emails broken across line boundaries by the PDF renderer.
  // Case 1 (break after the domain's final dot): "hui.wang6@ucalgary.\n" + "ca"
  // → "hui.wang6@ucalgary.ca". Anchored to a dot-terminated domain fragment plus a
  // SHORT bare-TLD continuation (2-4 letters, not followed by more identifier chars) —
  // a looser group-2 pattern greedily swallows the next merged "NameNamename.name@..."
  // record and glues unrelated people together (seen on ENSF381's TA table, where
  // "...ghaffarpour@ucalgary.\nca\nJohnPangasjohn.pangas@..." collapsed into one blob).
  sectionText = sectionText.replace(
    /([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.)\n([a-zA-Z]{2,4})(?![a-zA-Z0-9])/g,
    '$1$2'
  )
  // Case 2 (break before @): "nbart\nley@ucalgary.ca" → "nbartley@ucalgary.ca"
  // Only join when the first part starts with a lowercase letter (email usernames)
  // to avoid accidentally merging a word before a newline with an unrelated email.
  sectionText = sectionText.replace(
    /([a-z][a-z0-9._%+\-]{2,})\n([a-z0-9._%+\-]*@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/g,
    '$1$2'
  )

  const people = []
  const addPerson = (name, email) => {
    const n = name.replace(/^(?:Dr|Prof|Mr|Ms|Mrs)\.?\s+/i, '').trim()
    if (n.split(/\s+/).length < 2) return  // need at least first + last
    const e = normEmail(email)
    if (!people.some(p => p.name.toLowerCase() === n.toLowerCase())) people.push({ name: n, email: e })
  }

  // Post-process: expand truncated email suffixes using the full PDF text, then
  // strip first-name prefixes merged into email usernames by Schulich PDF rendering.
  // Called before each early-return so it always runs.
  const finalize = () => {
    // Reconstruct line-split emails in the raw text before using it for expand
    // lookups. PDFs sometimes split "ucalgary.\nca" across lines; the sectionText
    // preprocessing already fixes this, but the finalize expand searches `text`
    // (the raw parameter) — so we need the same fix applied there too.
    const expandText = text.replace(
      /([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.)\n([a-zA-Z]{2,4})(?![a-zA-Z0-9])/g, '$1$2')

    for (const person of people) {
      if (!person.email) continue

      // 1. Expand truncated email suffix — only when prefix looks cut off (≤3 chars).
      // "ley@ucalgary.ca" → "nbartley@ucalgary.ca".  Prefers the SHORTEST expansion.
      // Threshold of 3 chars prevents corrupting already-complete emails like "kwokd@...".
      const atIdx = person.email.lastIndexOf('@')
      if (atIdx >= 1 && atIdx <= 3) {
        const prefix = person.email.slice(0, atIdx)
        const domain = person.email.slice(atIdx)
        const esc    = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        const re     = new RegExp(`[a-zA-Z0-9._%+\\-]{2,}${esc(prefix)}${esc(domain)}`, 'gi')
        let best = person.email
        let m
        while ((m = re.exec(expandText)) !== null) {
          const found = m[0].toLowerCase()
          if (found.length > person.email.length &&
              (best === person.email || found.length < best.length)) {
            best = found
          }
        }
        person.email = best
      }

      // 2. Strip first-name prefix merged into email username.
      // "Norm Bartley" + "normnbartley@ucalgary.ca" → strip "norm" → "nbartley@ucalgary.ca".
      // Only strips when the first name (≥3 chars) is immediately followed by a letter (no separator).
      const firstName = person.name.split(' ')[0].toLowerCase()
      if (firstName.length >= 3 && person.email.startsWith(firstName)) {
        const after = person.email.slice(firstName.length)
        if (/^[a-z]/.test(after)) person.email = after
      }
    }
    return people
  }

  // Fix Schulich PDF column-merge rendering (no spaces between name parts / email)
  // Step 1: Split adjacent CamelCase words: "DanielKwok" → "Daniel Kwok"
  sectionText = sectionText.replace(/([A-Z][a-z'.\-]+)([A-Z][a-z'.\-]+)/g, '$1 $2')
  // Step 2: Insert space between name word and email when preceded by whitespace.
  // The lookbehind (?<=\s) prevents greedy splitting of merged name+email lines like
  // "Normnbartley@ucalgary.ca" (start of line, no preceding space) while still splitting
  // "Boma Alaliboboma.alalibo@..." (Alalibo is preceded by the space after Boma).
  sectionText = sectionText.replace(
    /(?<=\s)([A-Z][a-z'.\-]+)([a-z][a-z0-9._%+\-]{2,}@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/g, '$1 $2')
  // Step 3: Insert newline between email TLD and adjacent family name: ".caBartley" → ".ca\nBartley"
  sectionText = sectionText.replace(/(@[a-zA-Z0-9.\-]+\.[a-z]{2,3})([A-Z][a-z'.\-]+)/g, '$1\n$2')

  // Strategy 0a — first-name + email on one line, family name on next line
  // Handles Schulich format: "Deanna deanna.burgart1@ucalgary.ca\nBurgart"
  const fnEmailFamRe = /([A-Z][a-z'.\-]+) ([a-z][a-zA-Z0-9._%+\-]*@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})\n([A-Z][a-z'.\-]+)/g
  let fe
  while ((fe = fnEmailFamRe.exec(sectionText)) !== null) addPerson(fe[1] + ' ' + fe[3], fe[2])

  // Strategy 0 — same-line: name and email on the same line (table rows)
  const tableRowRe = /([A-Z][a-zA-Z.'\-]+(?:\s+[A-Z][a-zA-Z.'\-]+)+)\s+([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/g
  let tr
  while ((tr = tableRowRe.exec(sectionText)) !== null) addPerson(tr[1], tr[2])
  if (people.length > 0) return finalize()

  // Strategy 1 — explicit "Name: X" followed by "Email: Y" within 200 chars
  const namedRe = /(?:name|instructor|coordinator)[:\s]+([A-Z][a-zA-Z.'\-]+(?:\s+[A-Z][a-zA-Z.'\-]+)+)/g
  const emailTagRe = /email[:\s]+([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/gi
  const namedMatches = [...sectionText.matchAll(namedRe)]
  const emailTagMatches = [...sectionText.matchAll(emailTagRe)]
  if (namedMatches.length > 0 && emailTagMatches.length > 0) {
    for (let i = 0; i < namedMatches.length; i++)
      addPerson(namedMatches[i][1], emailTagMatches[i]?.[1] ?? null)
    if (people.length > 0) return finalize()
  }

  // Strategy 2 — find all emails, look back ≤150 chars for a name.
  // Strip trailing noise lines (blank, digit/phone sequences, room codes like
  // "ICT 411") that appear between the name and email in column-dump PDFs.
  const emailRe = /([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/g
  let em
  while ((em = emailRe.exec(sectionText)) !== null) {
    const before = sectionText.slice(Math.max(0, em.index - 150), em.index)
    const lines = before.split('\n')
    while (lines.length > 0) {
      const tail = lines[lines.length - 1].trim()
      if (tail === '' ||
          /^[\d\s\-()+./]+$/.test(tail) ||    // digit / phone lines
          /^[A-Z]{2,5}\s+\d/.test(tail))       // room codes: "ICT 411", "ST 036"
        lines.pop()
      else break
    }
    const trimmed = lines.join('\n')
    const nameM = trimmed.match(/\b([A-Z][a-zA-Z.'\-]+(?:\s+[A-Z][a-zA-Z.'\-]+)+)\s*$/)
    if (nameM) addPerson(nameM[1], em[1])
  }

  return finalize()
}

// Runs all extractors on the raw (unstripped) PDF text and returns a single
// consolidated result. Mirrors runner.mjs's preExtract().
export function preExtractAll(rawText) {
  const header = extractCourseHeader(rawText)
  return {
    course_code: header.course_code,
    course_name: header.course_name,
    semester:    header.semester,
    grade_scale: extractGradeScale(rawText),
    instructors: extractPeople(rawText, 'instructor'),
    teaching_assistants: extractPeople(rawText, 'ta'),
  }
}
