// scores shape: { [componentName]: number[] }
// Each component gets an array of length totalCount (null = blank)

export function getComponentResult(comp, rawScores) {
  const scores = rawScores || []
  const filled = scores
    .map((s, i) => ({ val: s, idx: i }))
    .filter(({ val }) => val !== null && val !== undefined && val !== '')

  if (filled.length === 0) return { grade: null, droppedIdx: null, usedScores: [] }

  const numeric = filled.map(f => ({ ...f, val: Number(f.val) }))

  if (comp.dropLowest && comp.totalCount > comp.countedCount && numeric.length > 1) {
    const sorted = [...numeric].sort((a, b) => a.val - b.val)
    const droppedIdx = sorted[0].idx
    const kept = numeric.filter(f => f.idx !== droppedIdx)
    const avg = kept.reduce((s, f) => s + f.val, 0) / kept.length
    return { grade: avg, droppedIdx, usedScores: kept.map(f => f.val) }
  }

  const avg = numeric.reduce((s, f) => s + f.val, 0) / numeric.length
  return { grade: avg, droppedIdx: null, usedScores: numeric.map(f => f.val) }
}

export function calculateCurrentGrade(components, scores) {
  let earnedWeightedPoints = 0
  let filledWeight = 0

  components.forEach(comp => {
    const { grade } = getComponentResult(comp, scores[comp.name])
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
    const { grade } = getComponentResult(comp, scores[comp.name])
    if (grade === null) {
      remainingWeight += comp.weight
    } else {
      earnedPoints += (grade / 100) * comp.weight
    }
  })

  const maxPossible = ((earnedPoints + remainingWeight) / totalWeight) * 100

  if (remainingWeight === 0) {
    const actual = (earnedPoints / totalWeight) * 100
    return { needed: null, maxPossible: actual, isImpossible: false, isDone: true, actual }
  }

  const targetPoints = (target / 100) * totalWeight
  const neededPoints = targetPoints - earnedPoints
  const neededPct = (neededPoints / remainingWeight) * 100

  return {
    needed: neededPct,
    maxPossible,
    isImpossible: neededPct > 100,
    isDone: false,
  }
}
