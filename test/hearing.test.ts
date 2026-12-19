import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadData } from '../src/cli/data.ts'
import { projectScene, view } from '../src/game/engine.ts'
import { sceneAt } from '../src/game/scenes.ts'
import { hearingTurn } from '../src/web/hearing-state.ts'
import { hearingText, testimony } from '../src/web/hearing-text.ts'
import { Session } from '../src/game/session.ts'

const data = loadData()
// Индексы из v2 до допроса. Эти партии нельзя строить через новый кодек.
const letters = [['continue'], ['attack', 1, 1, 1], ['attack', 0, 1, 1]]
const together = [...letters, ['choose', 0], ['continue'], ['choose', 1], ['choose', 1]]
const refused = [...together, ['choose', 2], ['choose', 0]]
const incoming = [...together, ['choose', 1], ['choose', 0]]
const stayed = [...together, ['choose', 0], ['choose', 0], ['choose', 0]]
const moved = [...together, ['choose', 0], ['choose', 1], ['choose', 0]]
const separate = [...letters, ['choose', 1], ['continue'], ['choose', 1], ['choose', 2], ['choose', 2], ['choose', 0]]
const delegated = [['continue'], ['delegate'], ['delegate'], ['choose', 0], ['continue'], ['choose', 0], ['choose', 0], ['choose', 2]]

function saved(actions: unknown[]) {
  return JSON.stringify({ version: 2, dataset: data.dataset, actions })
}

test('суд воспроизводит позицию по индексу v2, включая молчание и одноимённые улики', () => {
  for (const { start, reply, kind, years, kept = 0, result, weakened = [] } of [
    { start: refused, reply: 0, kind: null, years: 9, result: null },
    { start: refused, reply: 5, kind: 'witness', years: 8, result: 'ok', weakened: ['group'] },
    { start: refused, reply: 1, kind: 'amount', years: 5, kept: 1_960_000, result: 'ok', weakened: ['laundering'] },
    { start: refused, reply: 2, kind: 'exchange', years: 9, result: 'weak' },
    { start: incoming, reply: 0, kind: null, years: 8, result: null },
    { start: incoming, reply: 1, kind: 'amount', years: 4, kept: 1_960_000, result: 'ok', weakened: ['laundering'] },
    { start: stayed, reply: 0, kind: null, years: 9, result: null },
    { start: stayed, reply: 1, kind: 'amount', years: 10, result: 'caught' },
    { start: stayed, reply: 6, kind: 'key', years: 9, result: 'weak' },
    { start: moved, reply: 1, kind: 'amount', years: 5, kept: 1_960_000, result: 'ok', weakened: ['laundering'] },
    { start: separate, reply: 1, kind: 'amount', years: 9, result: 'ok' },
    { start: separate, reply: 2, kind: 'amount', years: 7, result: 'ok', weakened: ['fraud2'] },
    { start: delegated, reply: 1, kind: 'witness', years: 1, kept: 1_393_000, result: 'ok', weakened: ['fraud1', 'fraud2', 'laundering'] },
  ]) {
    const session = new Session(data)
    const restored = session.restore(saved(start))
    assert.ok(restored.accepted)
    const defense = projectScene(restored.view)
    assert.equal(defense.phase, 'defense')
    assert.equal(defense.challenged, null)
    const item = reply ? defense.disputes[reply - 1] : null
    assert.equal(item?.kind ?? null, kind)
    const position = item && { index: reply - 1, kind, text: item.text, weakened }
    const id = item ? restored.view.disputes[item.index].id : null
    const accepted = session.dispatch({ type: 'dispute', id }, restored.revision)
    assert.ok(accepted.accepted && accepted.recorded)
    const court = [...start, ['dispute', reply]]
    assert.equal(session.export(), saved(court))
    for (const phase of ['court', 'end']) {
      const history = saved(phase === 'court' ? court : [...court, ['continue']])
      const replay = new Session(data)
      const loaded = replay.restore(history)
      assert.ok(loaded.accepted)
      assert.deepEqual(loaded.events, [])
      assert.equal(replay.export(), history)
      for (const reveal of [false, true]) {
        const frame = projectScene(loaded.view, reveal)
        assert.equal(frame.phase, phase)
        assert.equal(frame.access, defense.access)
        assert.deepEqual(frame.challenged, position)
        assert.deepEqual(frame.disputes, [])
        assert.equal(frame.verdict?.years, years)
        assert.equal(frame.verdict?.money.kept, kept)
        assert.equal(frame.verdict?.disputeResult, result)
      }
    }
  }
})

test('сведения ключа и номера улик доступны только на своей стадии', () => {
  const pinned = { receive: 'fresh', dest: 'drop', hide: 'together' } as const
  for (const key of ['refuse', 'incoming', 'full'] as const) {
    const choices = { ...pinned, key }
    const raw = view(sceneAt('defense', data, { ...choices, cash: 'now' }), data)
    const early = projectScene(view(sceneAt('cash', data, choices), data), true)
    assert.equal(early.access, null)
    assert.equal(early.challenged, null)
    assert.deepEqual(early.disputes, [])
    const closed = projectScene(raw)
    const opened = projectScene(raw, true)
    assert.equal(closed.access, key)
    assert.deepEqual(closed.disputes.map(d => d.kind),
      ['common', 'amount', 'marat', 'witness', 'timur', 'mule', ...(key === 'refuse' ? [] : ['key'])])
    assert.deepEqual(closed.disputes.map(d => d.amounts), opened.disputes.map(d => d.amounts))
    assert.deepEqual(closed.disputes[1].amounts, { deposit: 1_980_000, withdrawal: 1_960_000 })
    assert.equal(closed.graph.payments.some(p => p.source === 'key'), false)
    if (key === 'refuse') {
      assert.deepEqual(opened, closed)
      continue
    }
    const owner = closed.disputes.find(d => d.kind === 'key')
    assert.ok(owner && owner.pair === null && owner.amounts === null)
    assert.ok(opened.disputes[owner.index].pair)
    const notes = opened.graph.payments.filter(p => p.source === 'key' && p.memo)
    assert.ok(notes.some(p => p.to === 'wallet:player'))
    assert.equal(notes.some(p => p.to !== 'wallet:player'), key === 'full')
    assert.deepEqual(projectScene(raw), closed)
  }
})

test('для спорной суммы нужны обе видимые операции и публичные платежи именно этой пары', () => {
  const raw = view(sceneAt('defense', data, { receive: 'same', dest: 'exchange', hide: 'together', key: 'full', cash: 'now' }), data)
  const item = projectScene(raw).disputes[0]
  assert.equal(item.kind, 'amount')
  const pair = item.pair
  assert.ok(pair)
  const output = raw.graph.payments.find(p => pair.includes(p.from))
  assert.ok(output)
  output.source = 'key'
  assert.equal(projectScene(raw).disputes[0].amounts, null)
  output.source = 'public'
  raw.graph.nodes = raw.graph.nodes.filter(n => n.id !== output.from)
  const hidden = projectScene(raw).disputes[0]
  assert.equal(hidden.pair, null)
  assert.equal(hidden.amounts, null)
})

test('одна попытка dispatch, даже при повторном входе в обработчик и одноимённых позициях', () => {
  for (const index of [null, 0, 1]) {
    const session = new Session(data)
    const start = session.restore(saved(separate))
    assert.ok(start.accepted)
    const calls: unknown[] = []
    const controller = hearingTurn(start.view.disputes, action => {
      calls.push(action)
      if (calls.length === 1) controller.step({ type: 'confirm' })
      session.dispatch(action, start.revision)
    })
    for (const topic of ['witness', 'trail'] as const) {
      controller.step({ type: 'ask', topic })
      controller.step({ type: 'press' })
      controller.step({ type: 'show', index: 0 })
    }
    controller.step({ type: 'select', index: 1 })
    controller.step({ type: 'select', index })
    assert.deepEqual(calls, [])
    controller.step({ type: 'confirm' })
    controller.step({ type: 'select', index: 0 })
    controller.step({ type: 'confirm' })
    assert.deepEqual(calls, [{ type: 'dispute', id: index === null ? null : start.view.disputes[index].id }])
    assert.equal(session.export(), saved([...separate, ['dispute', index === null ? 0 : index + 1]]))
  }
})

test('свидетель различает открытый путь, частичный вывод и совпадение сумм независимо от режима сравнения', () => {
  const open = sceneAt('defense', data, { receive: 'fresh', dest: 'exchange', hide: 'public', key: 'incoming' })
  const later = sceneAt('defense', data, { receive: 'same', dest: 'drop', hide: 'together', key: 'incoming', cash: 'later' })
  const now = sceneAt('defense', data, { receive: 'same', dest: 'exchange', hide: 'together', key: 'incoming', cash: 'now' })
  for (const language of ['ru', 'en'] as const) {
    const t = hearingText[language]
    for (const reveal of [false, true]) {
      const given = projectScene(view(open, data), reveal)
      assert.equal(testimony(given, 'trail', false, language), t.direct)
      assert.equal(testimony(given, 'trail', true, language), t.open)
      assert.ok(testimony(given, 'witness', false, language).includes(t.key.incoming))
      assert.equal(testimony(projectScene(view(later, data), reveal), 'trail', false, language), t.indirect)
      assert.equal(testimony(projectScene(view(now, data), reveal), 'trail', false, language), t.exchange)
    }
  }
})
