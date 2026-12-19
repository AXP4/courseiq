import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Component, Score } from '../src/types.ts'
import { newChild, newComponent } from '../src/utils/course.ts'
import { boxCount, componentResult, letterFor, neededFor, standingOf } from '../src/utils/grades.ts'
import { sampleCourse } from '../src/utils/sampleCourse.ts'

const component = (more: Partial<Component>): Component => ({ ...newComponent(), name: 'Labs', ...more })
const items = (...marks: string[]): Score => ({ mode: 'items', overall: '', items: marks })
const grade = (c: Component, entry: Score) => componentResult(c, entry).grade

const best3of4 = component({ counting_system: 'drop_lowest_x', total_count: 4, counted_count: 3, dropped_count: 1 })

test('drop-lowest', () => {
  const all = componentResult(best3of4, items('80', '50', '90', '100'))
  assert.deepEqual([all.grade, [...all.dropped]], [90, [1]])
  assert.deepEqual([...componentResult(best3of4, items('50', '90', '50', '100')).dropped], [2]) // a tie drops the later one
  assert.equal(grade(best3of4, items('90', '', '', '')), 30) // empty boxes count as 0 for now
  assert.deepEqual([...componentResult(best3of4, items('100', '100', '100', '')).dropped], [3]) // can't get better
  assert.equal(grade(best3of4, items('', '', '', '')), null)
})

test('"lowest 2 dropped" without a total', () => {
  const c = component({ counting_system: 'drop_lowest_x', total_count: 2, dropped_count: 2, counted_count: 0, unknown_total: true })
  assert.equal(boxCount(c), 3)
  assert.equal(grade(c, items('70', '80')), null) // both could still be dropped
  assert.equal(grade(c, items('70', '80', '90', '100')), 95)
})

test('points with a cap', () => {
  const c = component({ counting_system: 'points_cap', total_count: 5, points_max: 4, points_available: 10 })
  assert.equal(grade(c, items('2', '1')), 75)
  assert.equal(grade(c, items('2', '2', '2')), 100)
})

test('items with their own weights count by weight', () => {
  const c = component({ total_count: 3, counted_count: 3, children: [10, 20, 10].map((w, i) => ({ ...newChild(`Quiz ${i + 1}`), weight_percent: w })) })
  assert.equal(grade(c, items('100', '50', '100')), 75)
})

test('one overall mark replaces the items, and drop-lowest is skipped', () => {
  const entry: Score = { mode: 'overall', overall: '92', items: ['10', '10', '10', '10'] }
  assert.deepEqual(componentResult(best3of4, entry), { grade: 92, dropped: new Set() })
  assert.equal(grade(best3of4, { ...entry, mode: 'items' }), 10) // switching back keeps the items
  assert.equal(grade(best3of4, { ...entry, overall: '' }), null)
  assert.equal(grade(best3of4, { ...entry, overall: '130' }), 100)
})

test('the course grade, and what is still needed', () => {
  const { data } = sampleCourse({ id: '', season: 'Fall', year: 2026, firstDayOfClasses: '2026-09-01', lastDayOfClasses: '2026-12-04', startOfExams: null, endOfExams: null, termBreakStart: null, termBreakEnd: null })
  const overall = (mark: string): Score => ({ mode: 'overall', overall: mark, items: [] })
  const standing = standingOf(data, { Assignments: overall('80'), 'Midterm Exam': items('60') })
  assert.deepEqual(standing, { earned: 33, entered: 45, total: 100 })
  const needed = neededFor(77, standing)
  assert.deepEqual([needed.lowest, needed.highest, Math.round(needed.average!)], [33, 88, 80])
  assert.equal(neededFor(80, { earned: 75, entered: 100, total: 100 }).average, null)

  assert.deepEqual([100, 94.9, 49.9, 12].map(g => letterFor(data, g)), ['A+', 'A', 'D', 'F'])
  assert.equal(letterFor({ ...data, grade_scale: [] }, 90), null)
})
