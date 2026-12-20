import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadData } from '../src/cli/data.ts'
import { act, newGame, projectScene, view, type SceneView } from '../src/game/engine.ts'
import { receipts } from '../src/web/hunt/receipts.ts'

function board() {
  const data = loadData()
  const state = act(newGame(), { type: 'continue' }, data).state
  const { hunt } = projectScene(view(state, data))
  assert(hunt && hunt.pattern)
  return hunt
}

function series(hunt: NonNullable<SceneView['hunt']>, ...ids: string[]) {
  const table = receipts(hunt)
  for (const id of ids) table.pick(id)
  return table
}

test('Марат · любая перестановка повторных платежей даёт образец, промах сохраняет пару', () => {
  const hunt = board()
  const before = structuredClone(hunt)
  const [one, two, shop, three] = hunt.txs.map(t => t.txid)
  for (const [a, b, c] of [
    [one, two, three], [two, three, one], [three, one, two],
    [one, three, two], [two, one, three], [three, two, one],
  ]) {
    const table = series(hunt, a, b)
    const pair = table.state
    table.pick(shop)
    assert.deepEqual(table.state, { kind: 'miss', picks: [a, b, shop] })
    table.pick(c)
    assert.deepEqual(table.state, { kind: 'solved', picks: [a, b, c] })
    assert.deepEqual(pair, { kind: 'pair', picks: [a, b] })
    table.pick(c)
    assert.deepEqual(table.state, pair)
  }
  assert.deepEqual(hunt, before)
})

test('Марат · снятие, замена и сброс работают без повторного учёта квитанции', () => {
  const hunt = board()
  const [a, b, shop] = hunt.txs.map(t => t.txid)
  const table = series(hunt, shop, a)
  assert.equal(table.state.kind, 'mismatch')
  table.pick(b)
  assert.deepEqual(table.state, { kind: 'pair', picks: [a, b] })
  table.pick(a)
  assert.deepEqual(table.state, { kind: 'single', picks: [b] })
  const saved = table.state
  table.pick('неизвестная операция')
  assert.equal(table.state, saved)
  table.reset()
  assert.deepEqual(table.state, { kind: 'empty', picks: [] })
  assert(Object.isFrozen(saved) && Object.isFrozen(saved.picks))
})

test('Марат · совпадение только суммы или только адресата не образует пару', () => {
  const hunt = board()
  const [a, b, shop] = hunt.txs
  const { address, value } = shop.to[0]
  const original = b.to[0]
  for (const out of [{ address, value: original.value }, { address: original.address, value }]) {
    b.to = [out]
    assert.equal(series(hunt, a.txid, b.txid).state.kind, 'mismatch')
  }
})

test('Марат · даже три совпадения не заменяют доступное основание от движка', () => {
  const hunt = board()
  const [a, b, shop, c] = hunt.txs
  shop.to = a.to
  assert.equal(series(hunt, a.txid, b.txid, shop.txid).state.kind, 'miss')
  assert.equal(series({ ...hunt, pattern: null }, a.txid, b.txid, c.txid).state.kind, 'miss')
})
