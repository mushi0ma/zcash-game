import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadData } from '../src/cli/data.ts'
import { act, newGame, PHASES, view } from '../src/game/engine.ts'
import { sceneAt } from '../src/game/scenes.ts'
import { effectsFor } from '../src/sound/sounds.ts'

const data = loadData()
const start = newGame()

test('пролог показывает два закрытых факта без связи, ключа, владельцев и приговора', () => {
  const v = view(start, { ...data, disclose() { throw new Error('преждевременное раскрытие') } })
  assert.deepEqual(v.preview, {
    location: 'court',
    operations: [{ id: 'sealed-1', opened: false }, { id: 'sealed-2', opened: false }],
  })
  assert.deepEqual(v.graph, { nodes: [], links: [], payments: [] })
  assert.equal(v.observer, 'player')
  assert.equal(v.verdict, null)
  assert.equal(v.revealed, null)
  assert.equal(v.target, null)
  assert.deepEqual(v.disputes, [])
  assert.ok(v.canContinue)
  for (const phase of PHASES.slice(1)) assert.equal(view(sceneAt(phase, data), data).preview, null)
})

test('preview не зависит от иных сцен и существует ровно до начала охоты', () => {
  const v = view(start, data)
  for (const id of ['accomplice_share', 'accomplice_asks']) {
    const tx = data.ledger.find(t => t.txid === data.txids[id])!
    assert.equal(tx.vin.length + tx.vout.length, 0)
    assert.ok(tx.shielded.length > 0)
    assert.ok(!JSON.stringify(v).includes(tx.txid))
  }
  assert.notEqual(data.txids.accomplice_share, data.txids.accomplice_asks)
  const first = act(start, { type: 'continue' }, data)
  assert.deepEqual(first.events, [{ type: 'phase', phase: 'hunt:target1' }])
  const { hunt } = view(first.state, data)
  const opened = act(first.state, { type: 'open', address: hunt!.payees[0].address }, data)
  assert.deepEqual(opened.events, [{ type: 'open' }])
  assert.deepEqual(effectsFor(opened.events), ['open'])
})
