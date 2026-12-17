import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadData } from '../src/cli/data.ts'
import { nodeOf } from '../src/game/engine.ts'
import { Session } from '../src/game/session.ts'

const data = loadData()
// Индексы из журналов e0b8944. Генерация через текущий кодек скрыла бы перестановку вариантов.
const start = [['continue'], ['attack', 1, 1, 1], ['attack', 0, 1, 1]]
const games = [
  {
    title: 'пропуск счёта и молчание',
    actions: [...start, ['choose', 1], ['continue'], ['choose', 0], ['choose', 2], ['choose', 2], ['choose', 1], ['dispute', 0], ['continue']],
    choices: ['receive:fresh', 'dest:drop', 'hide:separate', 'key:refuse', 'cash:later'],
    disputesExchange: false,
  },
  {
    title: 'смена счёта и возражение против данных биржи',
    actions: [...start, ['choose', 0], ['continue'], ['choose', 1], ['choose', 1], ['choose', 0], ['choose', 1], ['choose', 0], ['dispute', 2], ['continue']],
    choices: ['receive:same', 'dest:exchange', 'hide:together', 'key:full', 'account:move', 'cash:now'],
    disputesExchange: true,
  },
]

for (const game of games) test('совместимость v2 · ' + game.title, () => {
  const session = new Session(data)
  const text = JSON.stringify({ version: 2, dataset: data.dataset, actions: game.actions })
  const loaded = session.restore(text)
  assert.ok(loaded.accepted)
  assert.deepEqual(loaded.events, [])
  assert.equal(loaded.view.phase, 'end')
  assert.equal(session.export(), text)
  const events = [...session.history()].flatMap(entry => entry.events)
  assert.deepEqual(events.filter(e => e.type === 'chose').map(e => e.decision + ':' + e.option), game.choices)
  const exchange = nodeOf(data.cast.exchange.taddrs[0])
  const disputed = loaded.view.graph.links.some(link =>
    (link.a === exchange || link.b === exchange) && link.reasons.some(reason => reason.disputed))
  assert.equal(disputed, game.disputesExchange)
  assert.equal(events.some(e => e.type === 'dispute'), game.disputesExchange)
})
