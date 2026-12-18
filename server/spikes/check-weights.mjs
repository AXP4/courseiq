// Do component weights add up to 100% in the answer key and in Claude's latest saved answers?
import fs from 'node:fs'
import { gtId } from '../../courseiq/test/runner.mjs'
import { GROUND_TRUTHS } from '../../courseiq/test/ground_truth.mjs'

const sum = course => course.grading_components.reduce((total, c) => total + (c.weight_percent ?? 0), 0)
for (const gt of GROUND_TRUTHS) {
  const text = fs.readFileSync(new URL(`./out/${gtId(gt)}.txt`, import.meta.url), 'utf8')
  const parsed = JSON.parse(text.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, ''))
  console.log(gtId(gt).padEnd(9), 'key', sum(gt), '| haiku', sum(parsed), '|', parsed.grading_components.map(c => `${c.name} ${c.weight_percent} ${c.counted_count}/${c.total_count}`).join('; '))
}
