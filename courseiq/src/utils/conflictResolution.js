// Compares Groq's parsed result against the regex pre-extractor's result and
// decides, field by field, whether the two answers are:
//   - the same fact, just formatted differently (cosmetic)  → silently prefer the
//     pre-extractor's verbatim text (it copied the source characters directly —
//     it cannot have "helpfully" reformatted anything)
//   - genuinely different facts                              → surface as a conflict
//     for the student to resolve (they have the actual outline in front of them)
import { nameSim, normEmail } from './preExtract'

// Lowercase, strip common punctuation, collapse whitespace. Two strings that
// normalize to the same thing are the same underlying fact — just formatted
// differently (capitalization, commas, dashes, periods…) — and don't need to
// be surfaced to the user as a disagreement.
export function normalizeForCompare(str) {
  if (str == null) return ''
  return String(str)
    .toLowerCase()
    .replace(/[.,\-–—'":;!?()]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function gradeScalesEqual(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
  const byMin = arr => [...arr].sort((x, y) => (y.min ?? 0) - (x.min ?? 0))
  const sa = byMin(a), sb = byMin(b)
  return sa.every((e, i) => {
    const o = sb[i]
    return e.letter === o.letter &&
      Math.abs((e.min ?? 0) - (o.min ?? 0)) <= 0.5 &&
      Math.abs((e.max ?? 0) - (o.max ?? 0)) <= 0.5
  })
}

// Compares one text field. Mutates `resolved` in place for the cosmetic / "Groq
// found nothing" cases (no conflict needed); pushes a conflict descriptor for
// genuine disagreements.
function resolveTextField(conflicts, resolved, id, label, groqValue, preValue, write) {
  if (preValue == null || preValue === '') return
  if (groqValue == null || groqValue === '') { write(resolved, preValue); return }
  if (normalizeForCompare(groqValue) === normalizeForCompare(preValue)) { write(resolved, preValue); return }
  conflicts.push({ id, label, groqValue, preValue })
}

// Finds the best-matching person across BOTH pre-extracted lists (instructors
// and TAs). Anchoring the comparison to "who teaches section X" rather than to
// "is this person classified as an instructor or a TA" sidesteps the documented
// swap failure mode entirely — a swap simply surfaces as "the matching person was
// found in the other bucket," which is irrelevant once we're comparing identities.
function bestPersonMatch(allPeople, name) {
  return allPeople
    .map(p => ({ p, sim: nameSim(p.name, name) }))
    .filter(x => x.sim >= 0.5)
    .sort((a, b) => b.sim - a.sim)[0]?.p ?? null
}

// Returns { resolvedCourse, conflicts }. `resolvedCourse` is a clone of `course`
// with every cosmetic-only / one-sided difference already silently applied —
// `conflicts` contains only the genuine disagreements that need a human call.
export function detectConflicts(course, pre) {
  const resolved = JSON.parse(JSON.stringify(course))
  const conflicts = []

  resolveTextField(conflicts, resolved, 'courseName', 'Course Name',
    resolved.courseName, pre.course_name, (r, v) => { r.courseName = v })

  resolveTextField(conflicts, resolved, 'courseCode', 'Course Code',
    resolved.courseCode, pre.course_code, (r, v) => { r.courseCode = v })

  // Semester: Groq splits it into { semester: "Winter", year: 2026 }; the
  // pre-extractor returns one combined label "Winter 2026". Combine to compare.
  if (pre.semester) {
    const m = pre.semester.match(/^(Winter|Spring|Summer|Fall)\s+(\d{4})$/)
    if (m) {
      const preLabel  = `${m[1]} ${m[2]}`
      const groqLabel = (resolved.semester && resolved.year) ? `${resolved.semester} ${resolved.year}` : null
      if (!groqLabel) {
        resolved.semester = m[1]
        resolved.year = Number(m[2])
      } else if (normalizeForCompare(groqLabel) !== normalizeForCompare(preLabel)) {
        conflicts.push({ id: 'semester', label: 'Semester', groqValue: groqLabel, preValue: preLabel })
      }
    }
  }

  // Grade scale — only compare when the pre-extractor was confident enough to answer.
  if (pre.grade_scale) {
    if (!Array.isArray(resolved.letterGradeScale) || resolved.letterGradeScale.length === 0) {
      resolved.letterGradeScale = pre.grade_scale
    } else if (!gradeScalesEqual(resolved.letterGradeScale, pre.grade_scale)) {
      conflicts.push({ id: 'gradeScale', label: 'Grading Scale', groqValue: resolved.letterGradeScale, preValue: pre.grade_scale })
    }
  }

  // Per-section instructor identity — anchored to "who teaches this section",
  // which naturally captures the documented instructor/TA swap failure mode.
  const allPeople = [...(pre.instructors || []), ...(pre.teaching_assistants || [])]
  ;(resolved.sections || []).forEach((section, idx) => {
    const groqInstr = section.instructor
    if (!groqInstr?.name) return

    const match = bestPersonMatch(allPeople, groqInstr.name)
    if (!match) return

    const nameSame  = normalizeForCompare(match.name) === normalizeForCompare(groqInstr.name)
    const groqEmail = normEmail(groqInstr.email)
    const preEmail  = normEmail(match.email)
    const emailSame = !preEmail || !groqEmail || groqEmail === preEmail

    if (nameSame && emailSame) {
      if (!groqEmail && preEmail) resolved.sections[idx].instructor = { ...groqInstr, email: match.email }
      return
    }
    if (!nameSame) {
      // Identity itself is in question (this is how a swap shows up) — let the
      // student pick the whole person, not just a field.
      conflicts.push({
        id: `instructor:${idx}`,
        label: `Instructor for section ${section.section || idx + 1}`,
        groqValue: { name: groqInstr.name, email: groqInstr.email },
        preValue:  { name: match.name, email: match.email },
      })
      return
    }
    // Same person, only the email disagrees (e.g. a typo in one source).
    conflicts.push({
      id: `instructor:${idx}:email`,
      label: `Email for ${match.name} (section ${section.section || idx + 1})`,
      groqValue: groqInstr.email,
      preValue:  match.email,
    })
  })

  // TA email mismatches — deliberately not inventing brand-new TA entries from
  // the pre-extractor's list alone (its section-text detection can itself be
  // wrong on badly-rendered PDFs — manufacturing entries from it would inject
  // noise rather than catch errors). Only compares against what Groq already claims.
  ;(resolved.teachingAssistants || []).forEach((ta, idx) => {
    if (!ta?.name) return
    const match = bestPersonMatch(pre.teaching_assistants || [], ta.name)
    if (!match) return

    const groqEmail = normEmail(ta.email)
    const preEmail  = normEmail(match.email)
    if (groqEmail && preEmail && groqEmail !== preEmail) {
      conflicts.push({ id: `ta:${idx}:email`, label: `Email for ${ta.name}`, groqValue: ta.email, preValue: match.email })
    } else if (!groqEmail && preEmail) {
      resolved.teachingAssistants[idx] = { ...ta, email: match.email }
    }
  })

  return { resolvedCourse: resolved, conflicts }
}

// `choices` = { [conflictId]: 'groq' | 'pre' }. Writes the chosen value back to
// the right spot in the schema for each conflict kind.
export function applyResolutions(resolvedCourse, conflicts, choices) {
  const next = JSON.parse(JSON.stringify(resolvedCourse))

  for (const conflict of conflicts) {
    const value = choices[conflict.id] === 'pre' ? conflict.preValue : conflict.groqValue

    if (conflict.id === 'courseName')      { next.courseName = value; continue }
    if (conflict.id === 'courseCode')      { next.courseCode = value; continue }
    if (conflict.id === 'gradeScale')      { next.letterGradeScale = value; continue }
    if (conflict.id === 'semester') {
      const m = value.match(/^(Winter|Spring|Summer|Fall)\s+(\d{4})$/)
      if (m) { next.semester = m[1]; next.year = Number(m[2]) }
      continue
    }

    const instrMatch = conflict.id.match(/^instructor:(\d+)(:email)?$/)
    if (instrMatch) {
      const idx = Number(instrMatch[1])
      next.sections[idx].instructor = instrMatch[2]
        ? { ...next.sections[idx].instructor, email: value }
        : { ...next.sections[idx].instructor, name: value.name, email: value.email }
      continue
    }

    const taMatch = conflict.id.match(/^ta:(\d+):email$/)
    if (taMatch) {
      const idx = Number(taMatch[1])
      next.teachingAssistants[idx] = { ...next.teachingAssistants[idx], email: value }
    }
  }

  return next
}
