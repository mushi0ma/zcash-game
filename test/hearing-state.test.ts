import assert from 'node:assert/strict'
import { test } from 'node:test'
import { advance, initialHearing, type Step } from '../src/web/hearing-state.ts'

test('допрос и смена темы не подменяют подготовленное возражение', () => {
  const start = initialHearing()
  const chosen = advance(start, { type: 'select', index: 4 }, 6)
  const asked = advance(chosen, { type: 'ask', topic: 'witness' }, 6)
  const shown = advance(asked, { type: 'show', index: 0 }, 6)
  const pressed = advance(shown, { type: 'press' }, 6)
  assert.deepEqual(pressed, { topic: 'witness', pressed: true, exhibited: 0, index: 4, submitted: false })
  assert.equal(advance(pressed, { type: 'press' }, 6), pressed)
  assert.equal(advance(pressed, { type: 'show', index: 0 }, 6), pressed)
  const changed = advance(pressed, { type: 'show', index: 5 }, 6)
  assert.deepEqual(changed, { ...pressed, exhibited: 5 })
  const trail = advance(changed, { type: 'ask', topic: 'trail' }, 6)
  assert.deepEqual(trail, { ...chosen, topic: 'trail' })
  assert.deepEqual(advance(trail, { type: 'back' }, 6), chosen)
  assert.equal(start.index, undefined)
  assert.equal(pressed.exhibited, 0)
  assert([start, chosen, asked, shown, pressed, changed, trail].every(Object.isFrozen))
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
