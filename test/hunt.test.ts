import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadData } from '../src/cli/data.ts'
import { projectScene, type Action } from '../src/game/engine.ts'
import { sceneActions } from '../src/game/scenes.ts'
import { addresses, Session } from '../src/game/session.ts'

const data = loadData()

function board() {
  const session = new Session(data)
  function play(action: Action) {
    const result = session.dispatch(action, session.current().revision)
    assert.ok(result.accepted)
    return result
  }
  for (const a of sceneActions(new URLSearchParams('scene=hunt:target2'), data)!) play(a)
  return { session, play }
}

test('одна пара у Тимура сначала не доказана, после открытия общего входа подтверждается', () => {
  const { session, play } = board()
  const before = session.current()
  const ids = addresses(before.view.hunt!)
  const pair = { type: 'link', a: ids[3], b: ids[1] } as const
  const original = session.export()
  const first = play(pair)
  assert.deepEqual(first.events, [{ type: 'link', proven: false }])
  assert.equal(first.recorded, false)
  assert.deepEqual(first.view, before.view)
  assert.equal(session.export(), original)
  const opened = play({ type: 'open', address: pair.a })
  const result = play(pair)
  assert.deepEqual(result.events, [{ type: 'link', proven: true }])
  assert.equal(result.view.graph.links.length, 1)
  assert.equal(result.view.hunt?.triesLeft, 3)
  assert.deepEqual(result.view.hunt?.linked, [[pair.a, pair.b]])
  const retry = session.dispatch({ ...pair, a: pair.b, b: pair.a }, result.revision)
  assert.ok(!retry.accepted && retry.reason === 'invalid-action')
  const restored = new Session(data).restore(session.export())
  assert.ok(restored.accepted)
  assert.deepEqual(restored.view, result.view)
  assert.deepEqual(restored.events, [])
  assert.deepEqual(projectScene(restored.view).hunt?.labels, projectScene(opened.view).hunt?.labels)
})

test('адреса и операции сохраняют метки при вставке более раннего платежа в хронологию', () => {
  const { session, play } = board()
  const raw = session.current().view
  const ids = addresses(raw.hunt!)
  const initial = projectScene(raw).hunt!
  const fifth = initial.txs[4].txid
  assert.equal(initial.labels.addresses[ids[3]], 'A4')
  assert.equal(initial.labels.transactions[fifth], 'T5')
  const opened = play({ type: 'open', address: ids[3] })
  const after = projectScene(opened.view).hunt!
  assert.notEqual(after.txs[4].txid, fifth)
  assert.equal(after.labels.transactions[fifth], 'T5')
  assert.equal(after.labels.addresses[ids[3]], 'A4')
  assert.deepEqual(Object.values(after.labels.addresses), ['A1', 'A2', 'A3', 'A4', 'A5'])
  assert.equal(Object.keys(initial.labels.addresses).length, 4)
  assert.equal(Object.keys(initial.labels.transactions).length, 5)
  assert.deepEqual(after.txs, opened.view.hunt?.txs)
  assert.ok(!('labels' in raw.hunt!))
})

test('письмо и метки переживают каждый префикс расследования в 24 порядках проверки пары', () => {
  const hit = sceneActions(new URLSearchParams('scene=receive'), data)!.at(-1)!
  const start = board().session.current().view.hunt!
  const ids = addresses(start)
  const letter = { type: 'attack', as: ids[1], amount: start.amounts[0], day: start.days[0] } as const
  const pair = (a: string, b: string): Action => ({ type: 'link', a, b })
  const bothWays = (i: number) => [pair(ids[i], ids[3]), pair(ids[3], ids[i])]
  for (const openIndex of [1, 3]) for (const one of bothWays(0)) for (const two of bothWays(1)) {
    const open = { type: 'open', address: ids[openIndex] } as const
    for (const moves of [[one, open, two], [open, one, two], [open, two, one]]) {
      const { session, play } = board()
      for (const move of [letter, ...moves, hit]) {
        const turn = play(move)
        const saved = session.export()
        const restored = session.restore(saved)
        assert.ok(restored.accepted && turn.recorded)
        assert.deepEqual(restored.events, [])
        assert.deepEqual(projectScene(restored.view), projectScene(turn.view))
        assert.equal(session.export(), saved)
        if (move === hit) {
          assert.equal(restored.view.phase, 'receive')
          continue
        }
        const hunt = restored.view.hunt!
        assert.equal(hunt.triesLeft, 2)
        assert.equal(hunt.tried[0].as, letter.as)
        assert.equal(hunt.payees.some(p => p.address === letter.as), hunt.linked.length !== 2)
        assert.equal(session.dispatch(letter, restored.revision).accepted, false)
        if (move.type === 'link') {
          const reverse = pair(move.b, move.a)
          assert.equal(session.dispatch(reverse, restored.revision).accepted, false)
        }
        assert.equal(session.export(), saved)
      }
    }
  }
})
