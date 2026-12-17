import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadData } from '../src/cli/data.ts'
import { complete } from '../src/game/court.ts'
import { act, newGame, PHASES, view, type Action, type GameState } from '../src/game/engine.ts'
import { legacyActions } from '../src/game/legacy.ts'
import { sceneAt } from '../src/game/scenes.ts'

const data = loadData()

function restore(expected: GameState) {
  const actions = legacyActions(JSON.stringify(expected), data)
  assert.ok(actions, expected.phase)
  const state = actions.reduce((s, action) => act(s, action, data).state, newGame())
  assert.deepEqual(state, expected)
}

test('старый снимок воспроизводится в каждой фазе', () => {
  for (const phase of PHASES) restore(sceneAt(phase, data))
})

test('старый снимок сохраняет порядок открытий, связей и ошибок текущей доски', () => {
  const start = sceneAt('hunt:target2', data)
  const first = view(start, data).hunt!
  const neighbors = [...new Set(first.txs.flatMap(t => [...t.from, ...t.to.map(o => o.address)]))]
    .filter(address => !first.opened.includes(address))
  const expanded = neighbors.map(address => act(start, { type: 'open', address }, data).state)
    .map(state => ({ state, hunt: view(state, data).hunt! }))
    .find(({ hunt }) => hunt.amounts.some(a => !first.amounts.includes(a)) && hunt.txs.some(t => t.from.length > 1))
  assert.ok(expanded)
  const amount = expanded.hunt.amounts.find(a => !first.amounts.includes(a))!
  const allowed = expanded.hunt.payees.flatMap(({ address: as }) => expanded.hunt.days.map(day => ({ type: 'attack', as, amount, day } satisfies Action)))
  const mistakes = allowed.filter(action => act(expanded.state, action, data).state.phase === 'hunt:target2')
  assert.ok(mistakes.length >= 3)
  const wrong = act(expanded.state, mistakes[0], data).state
  const [a, b] = expanded.hunt.txs.find(t => t.from.length > 1)!.from
  const linked = act(wrong, { type: 'link', a: b, b: a }, data).state
  restore(linked)

  const exhausted = mistakes.slice(0, 3).reduce((s, action) => act(s, action, data).state, expanded.state)
  assert.equal(exhausted.phase, 'receive')
  assert.equal(exhausted.wrong.target2.length, 3)
  assert.deepEqual(exhausted.board, { opened: [], linked: [] })
  restore(exhausted)
})

test('старый снимок охватывает 484 исхода суда с любым допустимым опровержением', () => {
  let total = 0
  let longest = 0
  for (const choices of complete({})) {
    const defense = sceneAt('defense', data, choices)
    for (const id of [null, ...view(defense, data).disputes.map(d => d.id)]) {
      const court = act(defense, { type: 'dispute', id }, data).state
      restore(act(court, { type: 'continue' }, data).state)
      longest = Math.max(longest, id?.length ?? 0)
      total++
    }
  }
  assert.equal(total, 484)
  assert.ok(longest > 128)
})

test('старый снимок отклоняет потерянные, подставленные и будущие поля', () => {
  const start = newGame()
  const defense = sceneAt('defense', data)
  const { dispute, ...incomplete } = start
  const hunt = sceneAt('hunt:target2', data)
  const t = view(hunt, data).hunt!.txs[0]
  const address = t.to[0].address
  for (const input of [
    incomplete,
    { ...start, version: 1 },
    { ...start, choices: { receive: 'same' } },
    { ...start, choices: { receive: ['same'] } },
    { ...start, board: { opened: [], linked: ['ab'] } },
    { ...start, wrong: { target1: [], target2: [{ as: address, amount: 1, day: '2026-03-02' }] } },
    { ...defense, dispute: view(defense, data).disputes[0].id },
    { ...defense, choices: { ...defense.choices, receive: undefined } },
    { ...defense, choices: { ...defense.choices, hide: 'public', account: 'move' } },
    { ...hunt, board: { opened: [address, address], linked: [] } },
  ]) assert.equal(legacyActions(JSON.stringify(input), data), null)
  assert.equal(legacyActions(']', data), null)
  assert.equal(legacyActions(' '.repeat(65_537), data), null)
})
