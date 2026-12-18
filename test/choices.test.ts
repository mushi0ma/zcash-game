import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadData } from '../src/cli/data.ts'
import { act, newGame, projectScene, view, type Action, type GameState } from '../src/game/engine.ts'
import { addresses, Session } from '../src/game/session.ts'
import { leadFor } from '../src/web/hunt/lead.ts'

const data = loadData()

test('у каждого порядка открытий и связей есть подсказка до образца без перебора писем', () => {
  const play = (s: GameState, a: Action) => act(s, a, data).state
  const frame = (s: GameState) => projectScene(view(s, data)).hunt!
  const visited = new Set<string>()
  function inspect(state: GameState) {
    const key = JSON.stringify([state.phase, state.board])
    if (visited.has(key)) return
    visited.add(key)
    let step = state
    for (let i = 0; i <= 3; i++) {
      const hint = leadFor(frame(step))
      assert.ok(hint)
      if (hint.type === 'pattern') {
        step = play(step, { type: 'pattern' })
        break
      }
      step = play(step, hint.type === 'open' ? { type: 'open', address: hint.address }
        : { type: 'link', a: hint.payment.from[0], b: hint.payment.from[1] })
    }
    assert.notEqual(step.phase, state.phase)
    assert.deepEqual(step.wrong, state.wrong)
    const hunt = frame(state)
    for (const a of addresses(hunt)) {
      if (!hunt.opened.includes(a)) inspect(play(state, { type: 'open', address: a }))
    }
    for (const tx of hunt.txs) {
      if (tx.from.length !== 2 || hunt.linked.some(pair => tx.from.every(a => pair.includes(a)))) continue
      const [a, b] = tx.from
      inspect(play(state, { type: 'link', a, b }))
      inspect(play(state, { type: 'link', a: b, b: a }))
    }
  }
  const start = play(newGame(), { type: 'continue' })
  inspect(start)
  inspect(play(start, { type: 'pattern' }))
  assert.equal(visited.size, 557)
})

test('причины остаются у своих писем, повтор поручения и подмена журнала не проходят', () => {
  const session = new Session(data)
  const send = (a: Action) => session.dispatch(a, session.current().revision)
  send({ type: 'continue' })
  const { as, amount } = session.current().view.hunt!.pattern!
  const day = '2026-02-23'
  send({ type: 'attack', as, amount, day })
  send({ type: 'attack', as, amount: 300000, day })
  const loaded = session.restore(session.export())
  assert.ok(loaded.accepted)
  assert.deepEqual(loaded.view.hunt!.tried.map(p => p.reason), ['day', 'amount'])
  assert.equal(loaded.view.hunt!.triesLeft, 1)
  const move = send({ type: 'delegate' })
  assert.ok(move.accepted && move.recorded)
  const saved = session.export()
  assert.deepEqual(move.view.delegated, ['target1'])
  assert.equal(move.view.trust, 30)
  assert.equal(session.dispatch({ type: 'delegate' }, loaded.revision).accepted, false)
  assert.equal(send({ type: 'pattern' }).accepted, false)
  for (const forged of [['pattern'], ['delegate', 0], ['pattern', 1]]) {
    const copy = JSON.parse(saved)
    copy.actions.push(forged)
    assert.equal(session.restore(JSON.stringify(copy)).accepted, false)
    assert.equal(session.export(), saved)
  }
})
