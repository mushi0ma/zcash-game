import assert from 'node:assert/strict'
import { test } from 'node:test'
import { windowTurn, type Step } from '../src/web/window-state.ts'

test('записи можно проверить или пропустить, а прежний лист закрыт уже при отправке', () => {
  for (const inspections of [0, 1, 2]) {
    const actions: unknown[] = []
    const turn = windowTurn('hunt:target3', action => {
      assert.equal(turn.draft.kind, 'done')
      actions.push(action)
      turn.step({ type: 'next' })
    })
    for (let i = 0; i < inspections; ++i) turn.step({ type: 'inspect' })
    turn.step({ type: 'pick', channel: 'exchange' })
    turn.step({ type: 'confirm' })
    assert.deepEqual(turn.draft, { kind: 'target', checked: inspections === 1 })
    assert.deepEqual(actions, [])
    turn.step({ type: 'next' })
    turn.step({ type: 'inspect' })
    turn.step({ type: 'next' })
    assert.deepEqual(actions, [{ type: 'continue' }])
  }
})

test('отмена очищает выбор, при замене уходит только последняя позиция', () => {
  const actions: unknown[] = []
  const turn = windowTurn('dest', action => {
    assert.equal(turn.draft.kind, 'done')
    actions.push(action)
    turn.step({ type: 'confirm' })
  })
  const drop: Step = { type: 'pick', channel: 'drop' }
  const exchange: Step = { type: 'pick', channel: 'exchange' }
  turn.step(drop)
  const saved = turn.draft
  turn.step({ type: 'cancel' })
  turn.step({ type: 'confirm' })
  turn.step({ type: 'next' })
  assert.deepEqual(turn.draft, { kind: 'dest', channel: null })
  turn.step(drop)
  turn.step(exchange)
  assert.deepEqual(saved, { kind: 'dest', channel: 'drop' })
  assert.deepEqual(turn.draft, { kind: 'dest', channel: 'exchange' })
  assert.deepEqual(actions, [])
  turn.step({ type: 'confirm' })
  turn.step(drop)
  turn.step({ type: 'confirm' })
  assert.deepEqual(actions, [{ type: 'choose', option: 'exchange' }])
})
