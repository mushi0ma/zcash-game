import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadData } from '../src/cli/data.ts'
import { act, newGame, projectScene, view, type Action, type GameState } from '../src/game/engine.ts'
import { candidates, inspectPayment, theory } from '../src/web/hunt/theory.ts'

const data = loadData()
const move = (s: GameState, action: Action) => act(s, action, data).state
const start = move(move(newGame(), { type: 'continue' }), { type: 'pattern' })
const board = (state: GameState) => projectScene(view(state, data)).hunt!
const first = board(start)
const [a1, a2, a3, a4] = Object.keys(first.labels.addresses)

test('опровержение частого получателя не доказывает вторую версию без третьего платежа', () => {
  const open = move(start, { type: 'open', address: a2 })
  const one = move(open, { type: 'link', a: a2, b: a4 })
  const two = move(one, { type: 'link', a: a4, b: a1 })
  assert.equal(theory(board(one), a2)?.kind, 'hypothesis')
  const hunt = board(two)
  const rejected = theory(hunt, a2)
  assert.equal(rejected?.kind, 'excluded')
  assert.deepEqual(rejected.chain.map(tx => hunt.labels.transactions[tx.txid]), ['T5', 'T6'])
  assert.equal(theory(hunt, a3)?.kind, 'hypothesis')
  assert.equal(hunt.pattern, null)
  for (const address of [a3, a4]) {
    const final = board(move(two, { type: 'open', address }))
    assert.equal(theory(final, a3)?.kind, 'supported')
    assert.equal(theory(final, a3)?.payments.length, 3)
    assert.equal(theory(final, a3)?.initial.length, 2)
  }
  assert.equal(theory(first, a2)?.kind, 'hypothesis')
  assert.equal(theory(first, a4), null)
  assert.equal(inspectPayment(first, rejected.chain[1].txid), null)
})

test('Тимур. Для каждого порядка и направления связей все предложенные проверки доступны и достаточны', () => {
  const pending = [start]
  const visited = new Set<string>()
  const states = new Set<string>()
  while (pending.length) {
    const state = pending.pop()!
    const key = JSON.stringify(state.board)
    if (visited.has(key)) continue
    visited.add(key)
    const hunt = board(state)
    const { opened, linked, labels } = hunt
    const label = (a: string) => labels.addresses[a]
    const pairs = linked.map(pair => pair.map(label).sort().join('+')).sort()
    states.add(JSON.stringify([opened.map(label).sort(), pairs]))
    const both = pairs.includes('A1+A4') && pairs.includes('A2+A4')
    const ready = both && (opened.includes(a3) || opened.includes(a4))
    assert.deepEqual(candidates(hunt), [a2, a3])
    assert.equal(theory(hunt, a2)?.kind, both ? 'excluded' : 'hypothesis')
    assert.equal(theory(hunt, a3)?.kind, ready ? 'supported' : 'hypothesis')
    assert.equal(Boolean(hunt.pattern), ready)
    const available = new Map<string, Action>()
    for (const tx of hunt.txs) {
      const inspected = inspectPayment(hunt, tx.txid)!
      assert.deepEqual(inspected.payment, tx)
      const names = [...tx.from, ...tx.to.map(out => out.address)]
      const remaining = names.filter(a => !opened.includes(a))
      assert.deepEqual(inspected.open.map(action => action.address), remaining)
      for (const action of inspected.open) available.set(action.address, action)
      const pair = tx.from.map(label).sort().join('+')
      if (tx.from.length < 2 || pairs.includes(pair)) {
        assert.equal(inspected.link, null)
      } else {
        const [a, b] = tx.from
        assert.deepEqual(inspected.link, { type: 'link', a, b })
        available.set(pair, inspected.link)
        available.set(pair + ' reverse', { type: 'link', a: b, b: a })
      }
    }
    assert.ok(ready || available.size)
    for (const action of available.values()) {
      const next = move(state, action)
      assert.notDeepEqual(next.board, state.board)
      pending.push(next)
    }
  }
  assert.equal(states.size, 52)
  assert.equal(visited.size, 552)
})
