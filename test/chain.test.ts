import assert from 'node:assert/strict'
import { test } from 'node:test'
import { empty, place, review, slips, type Layout } from '../src/web/chain-model.ts'

test('учебный лист не содержит ни участников, ни суммы закрытого платежа', () => {
  assert.deepEqual(slips.filter(slip => !('from' in slip)), [{ time: '21:14' }])
})

test('из любой раскладки можно собрать цепочку без сброса и повторов улик', () => {
  const answer = [1, 3, 0, 2]
  const reached = new Map<string, Layout>([[empty.join(), empty]])
  let full = 0
  for (const layout of reached.values()) {
    const pinned = layout.filter(index => index !== null)
    assert.equal(new Set(pinned).size, pinned.length)
    if (pinned.length === 4) full++
    const problem = review(layout)
    if (problem === null) assert.deepEqual(layout, answer)
    else assert.equal(problem.slot, layout.findIndex((value, i) => value !== answer[i]))

    // Fill the remaining slots with unused slips, then correct any mistakes by swaps.
    const unused = [...slips.keys()].filter(i => !layout.includes(i))
    let corrected: Layout = layout.map(i => i ?? unused.pop()!)
    for (const [slot, slip] of answer.entries()) {
      corrected = place(corrected, slot, slip)
      for (const index of slips.keys()) {
        if (layout[slot] === null && layout.includes(index)) continue
        const next = place(layout, slot, index)
        reached.set(next.join(), next)
      }
    }
    assert.equal(review(corrected), null)
  }
  assert.equal(full, 24)
  assert.equal(reached.size, 209)
})
