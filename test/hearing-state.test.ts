import assert from 'node:assert/strict'
import { test } from 'node:test'
import { advance, initialHearing, type Step } from '../src/web/hearing-state.ts'

test('допрос и смена темы не подменяют подготовленное возражение', () => {
  const start = initialHearing()
  const chosen = advance(start, { type: 'select', index: 4 }, 6)
  const asked = advance(chosen, { type: 'ask', topic: 'witness' }, 6)
  const shown = advance(asked, { type: 'show', index: 0 }, 6)
  const pressed = advance(shown, { type: 'press' }, 6)
  assert.deepEqual(pressed, {
    topic: 'witness', pressed: true, exhibited: 0, index: 4, submitted: false, notes: { witness: 2, trail: 0 },
  })
  assert.equal(advance(pressed, { type: 'press' }, 6), pressed)
  assert.equal(advance(pressed, { type: 'show', index: 0 }, 6), pressed)
  const changed = advance(pressed, { type: 'show', index: 5 }, 6)
  assert.deepEqual(changed, { ...pressed, exhibited: 5 })
  const trail = advance(changed, { type: 'ask', topic: 'trail' }, 6)
  assert.deepEqual(trail, { ...chosen, topic: 'trail', notes: { witness: 2, trail: 1 } })
  assert.deepEqual(advance(trail, { type: 'back' }, 6), { ...chosen, notes: trail.notes })
  assert.equal(start.index, undefined)
  assert.equal(pressed.exhibited, 0)
  assert([start, chosen, asked, shown, pressed, changed, trail].every(Object.isFrozen))
})

test('протокол сохраняет ответы обеих тем, а повторный разговор начинается с первого вопроса', () => {
  const start = initialHearing()
  assert.deepEqual(start.notes, { witness: 0, trail: 0 })
  const trail = advance(start, { type: 'ask', topic: 'trail' }, 5)
  const witness = advance(trail, { type: 'ask', topic: 'witness' }, 5)
  const pressed = advance(witness, { type: 'press' }, 5)
  const back = advance(pressed, { type: 'back' }, 5)
  const again = advance(back, { type: 'ask', topic: 'witness' }, 5)
  assert.deepEqual(trail.notes, { witness: 0, trail: 1 })
  assert.deepEqual(witness.notes, { witness: 1, trail: 1 })
  assert.deepEqual(back.notes, { witness: 2, trail: 1 })
  assert.deepEqual(again, { ...pressed, pressed: false })
  assert.deepEqual(advance(again, { type: 'press' }, 5), pressed)
  const other = advance(again, { type: 'ask', topic: 'trail' }, 5)
  const complete = advance(other, { type: 'press' }, 5)
  const restart = advance(complete, { type: 'ask', topic: 'trail' }, 5)
  assert.equal(restart.pressed, false)
  assert.deepEqual(restart.notes, { witness: 2, trail: 2 })
  assert([start, trail, witness, pressed, back, again, other, complete, restart].every(d => Object.isFrozen(d.notes)))
  assert.deepEqual(initialHearing().notes, { witness: 0, trail: 0 })
})

test('молчание доступно сразу, его можно заменить и подтвердить только один раз', () => {
  for (const count of [0, 1, 2, 5, 8]) {
    const start = initialHearing()
    assert.equal(advance(start, { type: 'confirm' }, count), start)
    const silent = advance(start, { type: 'select', index: null }, count)
    assert.deepEqual(silent, { ...start, index: null })
    for (const index of [null, ...Array.from({ length: count }, (_, i) => i)]) {
      const chosen = advance(silent, { type: 'select', index }, count)
      assert.deepEqual(chosen, { ...silent, index })
      assert.deepEqual(advance(chosen, { type: 'select', index: null }, count), silent)
      const sent = advance(chosen, { type: 'confirm' }, count)
      assert.deepEqual(sent, { ...chosen, submitted: true })
      const repeats: Step[] = [
        { type: 'confirm' }, { type: 'select', index: null }, { type: 'select', index: 0 },
        { type: 'ask', topic: 'witness' }, { type: 'show', index: 0 }, { type: 'press' }, { type: 'back' },
      ]
      for (const step of repeats) assert.equal(advance(sent, step, count), sent)
    }
  }
})

test('до вопроса документ недоступен, неверные индексы не меняют черновик', () => {
  const start = initialHearing()
  assert.equal(advance(start, { type: 'back' }, 2), start)
  assert.equal(advance(start, { type: 'press' }, 2), start)
  assert.equal(advance(start, { type: 'show', index: 0 }, 2), start)
  const asked = advance(start, { type: 'ask', topic: 'trail' }, 2)
  const shown = advance(asked, { type: 'show', index: 1 }, 2)
  assert.equal(advance(shown, { type: 'confirm' }, 2), shown)
  const draft = advance(shown, { type: 'select', index: 1 }, 2)
  for (const index of [-1, 1.5, 2, Infinity, NaN]) {
    assert.equal(advance(draft, { type: 'show', index }, 2), draft)
    assert.equal(advance(draft, { type: 'select', index }, 2), draft)
  }
  assert.equal(advance(draft, { type: 'confirm' }, 1), draft)
})
