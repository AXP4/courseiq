// Grade maths. Marks are kept as typed text; "" means not entered yet.
import type { Component, Course, Score, Scores } from '../types.ts'
import { numbered } from './course.ts'

export type Result = { grade: number | null; dropped: Set<number>; points?: number }
const NONE: Result = { grade: null, dropped: new Set() }

const isEmpty = (mark: string | undefined) => mark === undefined || mark.trim() === '' || Number.isNaN(Number(mark))
const clamp = (mark: string) => Math.min(100, Math.max(0, Number(mark)))
const average = (values: number[]) => values.reduce((s, v) => s + v, 0) / values.length

const drops = (c: Component) => c.counting_system === 'drop_lowest_x' || c.counting_system === 'best_x'
export const isPointsCap = (c: Component) => c.counting_system === 'points_cap' && !!c.points_max
/** "Lowest 2 dropped" without a total: the student adds boxes as marks come in */
export const isOpenEnded = (c: Component) => drops(c) && (c.unknown_total || !c.counted_count || !c.total_count)
const dropCount = (c: Component) => c.dropped_count ?? c.total_count ?? 0

export function boxCount(c: Component, entry?: Score) {
  if (isOpenEnded(c)) return Math.max(2, dropCount(c) + 1, entry?.items.length ?? 0)
  return Math.max(1, c.total_count ?? c.children.length)
}

export function boxLabels(c: Component, count: number): string[] {
  if (c.children.length === count && count > 1) return c.children.map((child, i) => child.name || `#${i + 1}`)
  const name = c.children.length === 1 ? c.children[0].name : ''
  return Array.from({ length: count }, (_, i) => count === 1 ? '' : name ? numbered(name, i + 1) : `#${i + 1}`)
}
export const pointsOf = (c: Component, box: number) =>
  (c.children.length === 1 ? c.children[0] : c.children[box])?.points_value ?? 1

/** "Quiz 1: 10%, Quiz 2: 20%": marks count by their own weight, not equally */
function ownWeights(c: Component, count: number): number[] | null {
  if (c.counting_system !== 'all' || c.children.length !== count) return null
  const weights = c.children.map(child => child.weight_percent)
  return weights.every(w => w !== null && w > 0) && new Set(weights).size > 1 ? weights as number[] : null
}

function itemsResult(c: Component, items: string[]): Result {
  if (items.every(isEmpty)) return NONE

  if (isPointsCap(c)) {
    const points = items.reduce((sum, m) => isEmpty(m) ? sum : sum + Math.max(0, Number(m)), 0)
    return { grade: Math.min(points, c.points_max!) / c.points_max! * 100, dropped: new Set(), points }
  }

  // On a tie, the later mark is dropped
  const lowest = (marks: { value: number; box: number }[], n: number) =>
    new Set([...marks].sort((a, b) => a.value - b.value || b.box - a.box).slice(0, n).map(m => m.box))
  const filledIn = items.flatMap((m, box) => isEmpty(m) ? [] : [{ value: clamp(m), box }])
  const keep = (dropped: Set<number>): Result => ({ grade: average(filledIn.filter(m => !dropped.has(m.box)).map(m => m.value)), dropped })

  if (isOpenEnded(c)) return filledIn.length > dropCount(c) ? keep(lowest(filledIn, dropCount(c))) : NONE

  const count = boxCount(c)
  const marks = filledIn.filter(m => m.box < count)
  if (!marks.length) return NONE
  const weights = ownWeights(c, count)
  if (weights) return { grade: marks.reduce((s, m) => s + m.value * weights[m.box], 0) / weights.reduce((a, b) => a + b), dropped: new Set() }

  const counted = drops(c) ? Math.min(c.counted_count!, count) : count
  if (marks.length > counted) return keep(lowest(marks, marks.length - counted))
  // All the marks that count are 100: nothing later can change that, so the rest is dropped already
  if (counted < count && marks.length === counted && marks.every(m => m.value === 100))
    return { grade: 100, dropped: new Set(Array.from({ length: count }, (_, i) => i).filter(i => isEmpty(items[i]))) }
  // Until then, what isn't filled in counts as 0
  return { grade: marks.reduce((s, m) => s + m.value, 0) / counted, dropped: new Set() }
}

/** A component's grade: the single overall mark, or worked out from its items */
export function componentResult(c: Component, entry?: Score): Result {
  if (!entry) return NONE
  if (entry.mode === 'overall') return isEmpty(entry.overall) ? NONE : { grade: clamp(entry.overall), dropped: new Set() }
  return itemsResult(c, entry.items)
}

export type Standing = { earned: number; entered: number; total: number } // in % of the course
export function standingOf(data: Course, scores: Scores): Standing {
  const standing = { earned: 0, entered: 0, total: 0 }
  for (const c of data.grading_components) {
    const weight = c.weight_percent ?? 0
    standing.total += weight
    const { grade } = componentResult(c, scores[c.name])
    if (grade === null) continue
    standing.earned += grade / 100 * weight
    standing.entered += weight
  }
  return standing
}

export type Needed = { lowest: number; highest: number; average: number | null } // average is null when nothing is left
export function neededFor(target: number, { earned, entered, total }: Standing): Needed {
  const left = total - entered
  return {
    lowest: earned / total * 100,
    highest: (earned + left) / total * 100,
    average: left > 0.001 ? (target / 100 * total - earned) / left * 100 : null,
  }
}

/** The best letter whose minimum is reached. "max" is ignored: outlines print it with gaps. */
export function letterFor(data: Course, grade: number): string | null {
  const reached = data.grade_scale.filter(g => g.min !== null && grade >= g.min)
  return reached.sort((a, b) => b.min! - a.min!)[0]?.letter ?? null
}
