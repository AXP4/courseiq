// scores shape: { [componentName]: number[] }
// Each component gets an array of length totalCount (null = blank)

export function isPointsCap(comp) {
  return comp.pointsMax != null && comp.pointsAvailable != null
}

// Points-cap mode: each slot holds a raw point value (e.g. 0, 1, or 2).
// Total is capped at pointsMax, then expressed as a percentage of pointsMax.
export function getPointsCapResult(comp, rawScores) {
  const scores = rawScores || []
  const hasAny = scores.some(s => s !== '' && s !== null && s !== undefined)
  if (!hasAny) return { grade: null, pointsEarned: 0, pointsCapped: 0 }

  const total = scores.reduce((sum, s) => {
    if (s === '' || s === null || s === undefined) return sum
    return sum + Math.max(0, Number(s) || 0)
  }, 0)

  const capped = Math.min(total, comp.pointsMax)
  const grade  = (capped / comp.pointsMax) * 100
  return { grade, pointsEarned: total, pointsCapped: capped }
}

export function getComponentResult(comp, rawScores) {
  const scores = rawScores || []

  // ── Unknown-total dynamic mode ─────────────────────────────────────────────
  // Triggered by unknownTotal:true OR by legacy data where countedCount was parsed as 0
  // (outline said "lowest X dropped" without stating total count).
  // comp.totalCount stores the drop count; empty slots are never treated as 0.
  if ((comp.unknownTotal || !comp.countedCount) && comp.dropLowest) {
    const dropCount = Math.max(0, comp.totalCount || 0)
    const filled = scores
      .map((raw, idx) => {
        if (raw === '' || raw === null || raw === undefined) return null
        return { val: Math.min(100, Math.max(0, Number(raw))), idx }
      })
      .filter(Boolean)

    if (filled.length <= dropCount) {
      return { grade: null, droppedIdxs: new Set(), usedScores: [] }
    }

    // Ties: drop the last occurrence (highest index) first
    const sorted      = [...filled].sort((a, b) => a.val - b.val || b.idx - a.idx)
    const droppedIdxs = new Set(sorted.slice(0, dropCount).map(f => f.idx))
    const kept        = filled.filter(f => !droppedIdxs.has(f.idx))
    const avg         = kept.reduce((s, f) => s + f.val, 0) / kept.length
    return { grade: avg, droppedIdxs, usedScores: kept.map(f => f.val) }
  }

  // ── Fixed-total mode ───────────────────────────────────────────────────────
  const count        = Math.max(1, comp.totalCount || 1)
  const isDropLowest = comp.dropLowest && comp.totalCount > comp.countedCount
  const countedCount = Math.max(1, comp.countedCount || count)

  const hasAnyEntry = scores.some(s => s !== '' && s !== null && s !== undefined)
  if (!hasAnyEntry) return { grade: null, droppedIdxs: new Set(), usedScores: [] }

  const allFilled = Array.from({ length: count }).every((_, i) => {
    const s = scores[i]
    return s !== '' && s !== null && s !== undefined
  })

  const numeric = Array.from({ length: count }, (_, i) => {
    const raw     = scores[i]
    const isEmpty = raw === '' || raw === null || raw === undefined
    return { val: Math.min(100, Math.max(0, isEmpty ? 0 : Number(raw))), idx: i, isEmpty }
  })

  if (isDropLowest && count > 1) {
    const dropCount = count - countedCount
    const filled    = numeric.filter(f => !f.isEmpty)
    const empty     = numeric.filter(f => f.isEmpty)

    // Rule 2: exactly countedCount filled and every one is 100 → auto-drop the rest.
    // Nothing the student submits later can ever displace a 100, so show it immediately.
    if (filled.length === countedCount && filled.every(f => f.val === 100)) {
      return { grade: 100, droppedIdxs: new Set(empty.map(f => f.idx)), usedScores: Array(countedCount).fill(100) }
    }

    // Rules 4-6: all fields filled → value-based drop.
    // Tiebreaker: drop the last (highest-index) occurrence so equal scores at the end
    // are dropped before earlier ones (Rules 5 & 6).
    if (allFilled) {
      const sorted      = [...numeric].sort((a, b) => a.val - b.val || b.idx - a.idx)
      const droppedIdxs = new Set(sorted.slice(0, dropCount).map(f => f.idx))
      const kept        = numeric.filter(f => !droppedIdxs.has(f.idx))
      const avg         = kept.reduce((s, f) => s + f.val, 0) / kept.length
      return { grade: avg, droppedIdxs, usedScores: kept.map(f => f.val) }
    }

    // More than countedCount filled but not all: apply partial value-based drop so
    // the grade never exceeds 100% and already-submitted extras show their drop status.
    if (filled.length > countedCount) {
      const partialDropCount = filled.length - countedCount
      const sortedFilled     = [...filled].sort((a, b) => a.val - b.val || b.idx - a.idx)
      const droppedIdxs      = new Set(sortedFilled.slice(0, partialDropCount).map(f => f.idx))
      const kept             = filled.filter(f => !droppedIdxs.has(f.idx))
      const avg              = kept.reduce((s, f) => s + f.val, 0) / kept.length
      return { grade: avg, droppedIdxs, usedScores: kept.map(f => f.val) }
    }

    // Rules 1 & 3: fewer than countedCount filled, or countedCount filled but not
    // all 100 — show no red fields; grade accumulates normally (empty slots = 0).
    const avg = numeric.reduce((s, f) => s + f.val, 0) / countedCount
    return { grade: avg, droppedIdxs: new Set(), usedScores: numeric.map(f => f.val) }
  }

  // Non-drop path
  const denominator = isDropLowest ? countedCount : numeric.length
  const avg = numeric.reduce((s, f) => s + f.val, 0) / denominator
  return { grade: avg, droppedIdxs: new Set(), usedScores: numeric.map(f => f.val) }
}

export function calculateCurrentGrade(components, scores) {
  let earnedWeightedPoints = 0
  let filledWeight = 0

  components.forEach(comp => {
    const { grade } = isPointsCap(comp)
      ? getPointsCapResult(comp, scores[comp.name])
      : getComponentResult(comp, scores[comp.name])
    if (grade === null) return
    earnedWeightedPoints += (grade / 100) * comp.weight
    filledWeight += comp.weight
  })

  return {
    coursePoints: earnedWeightedPoints,   // points earned out of total weight
    filledWeight,
    currentPct: filledWeight > 0 ? (earnedWeightedPoints / filledWeight) * 100 : null,
  }
}

export function calculateNeeded(components, scores, target) {
  const totalWeight = components.reduce((s, c) => s + c.weight, 0)
  let earnedPoints = 0
  let remainingWeight = 0

  components.forEach(comp => {
    const { grade } = isPointsCap(comp)
      ? getPointsCapResult(comp, scores[comp.name])
      : getComponentResult(comp, scores[comp.name])
    if (grade === null) {
      remainingWeight += comp.weight
    } else {
      earnedPoints += (grade / 100) * comp.weight
    }
  })

  const maxPossible = ((earnedPoints + remainingWeight) / totalWeight) * 100
  const minPossible = (earnedPoints / totalWeight) * 100

  if (remainingWeight === 0) {
    const actual = minPossible
    return { needed: null, maxPossible: actual, minPossible: actual, isImpossible: false, isAlreadyAchieved: false, isDone: true, actual }
  }

  const targetPoints = (target / 100) * totalWeight
  const neededPoints = targetPoints - earnedPoints
  const neededPct    = (neededPoints / remainingWeight) * 100

  return {
    needed:           neededPct,
    maxPossible,
    minPossible,
    isImpossible:     neededPct > 100,
    isAlreadyAchieved: neededPct <= 0,
    isDone:           false,
  }
}
