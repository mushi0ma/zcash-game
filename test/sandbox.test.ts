import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadData } from '../src/cli/data.ts'
import { Sandbox } from '../src/game/sandbox.ts'
import { Session } from '../src/game/session.ts'

const data = loadData()

test('песочница ходит назад и вперёд, а новый принятый ход отрезает будущую ветку', () => {
  const sandbox = new Sandbox(data)
  sandbox.scene(new URLSearchParams('scene=end'))
  const end = sandbox.current()
  const endIndex = sandbox.index
  const endSave = sandbox.export()
  const defense = sandbox.entries.findIndex(({ view }) => view.phase === 'defense')
  assert.ok(defense > 0 && defense < endIndex)
  assert.equal(sandbox.entries[0].view.phase, 'prologue')
  assert.ok(sandbox.entries.slice(1).some(({ events }) => events.length > 0))

  sandbox.seek(defense)
  const at = sandbox.current()
  assert.equal(at.view.phase, 'defense')
  assert.ok(at.revision > end.revision)
  assert.deepEqual(sandbox.dispatch({ type: 'dispute', id: null }, end.revision), {
    accepted: false, reason: 'stale', revision: at.revision,
  })
  assert.ok(!sandbox.dispatch({ type: 'continue' }, at.revision).accepted)
  assert.equal(sandbox.entries.length, endIndex + 1)

  sandbox.seek(endIndex)
  assert.deepEqual(sandbox.current().view, end.view)
  assert.equal(sandbox.export(), endSave)
  sandbox.seek(defense)
  const before = sandbox.current()
  const result = sandbox.dispatch({ type: 'dispute', id: before.view.disputes[0].id }, before.revision)
  assert.ok(result.accepted)
  assert.equal(result.view.phase, 'court')
  assert.equal(sandbox.index, defense + 1)
  assert.equal(sandbox.entries.length, defense + 2)
  assert.throws(() => sandbox.seek(endIndex), RangeError)
  assert.notEqual(sandbox.export(), endSave)
})

test('сохранение повторяет принятые ходы и опускает ложную связь', () => {
  const sandbox = new Sandbox(data)
  const opened = sandbox.dispatch({ type: 'continue' }, sandbox.current().revision)
  assert.ok(opened.accepted && opened.view.hunt)
  const { opened: [a], payees: [{ address: b }] } = opened.view.hunt
  const before = sandbox.export()
  const rejectedLink = sandbox.dispatch({ type: 'link', a, b }, opened.revision)
  assert.ok(rejectedLink.accepted)
  assert.equal(sandbox.index, 2)
  assert.deepEqual(sandbox.entries[2].events, [{ type: 'link', proven: false }])
  assert.equal(sandbox.entries[2].action, 'link')
  assert.equal(sandbox.export(), before)

  rejectedLink.events.length = 0
  sandbox.entries[2].events.length = 0
  assert.equal(sandbox.entries[2].events.length, 1)
  const old = sandbox.current()
  assert.equal(sandbox.restore(before), 'ok')
  assert.equal(sandbox.index, 1)
  assert.deepEqual(sandbox.entries.map(({ action, events }) => [action, events]), [
    [null, []], ['continue', [{ type: 'phase', phase: 'hunt:target1' }]],
  ])
  assert.deepEqual(sandbox.current().view, old.view)
  assert.ok(sandbox.current().revision > old.revision)
})

test('сброс сцены меняет ревизию, а отказ загрузки сохраняет текущую историю', () => {
  const sandbox = new Sandbox(data)
  sandbox.scene(new URLSearchParams('scene=defense&key=refuse'))
  const at = sandbox.current()
  const original = sandbox.export()
  const payload = JSON.parse(original)
  const entries = sandbox.entries
  assert.equal(sandbox.restore(JSON.stringify({ ...payload, version: -1 })), 'version')
  assert.equal(sandbox.restore(JSON.stringify({ ...payload, dataset: 'other' })), 'dataset')
  assert.equal(sandbox.restore('{'), 'invalid-save')
  assert.throws(() => sandbox.scene(new URLSearchParams('scene=prologue&key=refuse')))
  assert.deepEqual(sandbox.current(), at)
  assert.deepEqual(sandbox.entries, entries)
  assert.equal(sandbox.export(), original)

  sandbox.scene(new URLSearchParams())
  assert.equal(sandbox.index, 0)
  assert.deepEqual(sandbox.entries, [{ action: null, events: [], view: sandbox.current().view }])
  assert.equal(sandbox.current().view.phase, 'prologue')
  assert.ok(sandbox.current().revision > at.revision)
  assert.ok(!sandbox.dispatch({ type: 'continue' }, at.revision).accepted)
})

test('сравнение возражения с молчанием сохраняет текущий кадр, будущее и основную партию', () => {
  const game = new Session(data)
  assert.ok(game.dispatch({ type: 'continue' }, game.current().revision).accepted)
  const gameSave = game.export()
  const sandbox = new Sandbox(data)
  assert.throws(() => sandbox.compare('unavailable'))
  sandbox.scene(new URLSearchParams('scene=court&dispute=caught'))
  const last = sandbox.current().view
  sandbox.seek(sandbox.index - 1)
  const now = sandbox.current()
  const entries = sandbox.entries
  const save = sandbox.export()
  const comparisons = now.view.disputes.map(({ id }) => sandbox.compare(id))
  const comparison = comparisons.find(({ challenged }) => challenged.verdict?.caught)
  assert.ok(comparison)
  assert.deepEqual(comparison.challenged, last)
  assert.equal(comparison.silent.phase, 'court')
  assert.equal(comparison.silent.verdict?.caught, false)
  assert.ok(comparison.silent.verdict!.years < comparison.challenged.verdict!.years)
  assert.throws(() => sandbox.compare('unavailable'))
  assert.deepEqual(sandbox.current(), now)
  assert.deepEqual(sandbox.entries, entries)
  assert.equal(sandbox.export(), save)
  assert.equal(game.export(), gameSave)
})
