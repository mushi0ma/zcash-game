import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addrId, buildGraph, payees, personId, sealedId, trace, type TimedTx } from '../src/core/graph.ts'
import { checkMemo } from '../src/core/memo.ts'
import { visibleSteps } from '../src/core/story.ts'
import type { CaseFile, Disclosure, Step } from '../src/core/types.ts'

const DAY = 86_400
const empty: CaseFile = { claims: [], keys: [], refutations: [] }
const tx = (txid: string, at: number, vin: [string, number][], vout: [string, number][], valueBalance?: number): TimedTx => ({
  txid, at, height: 1, time: 1, fee: 10_000,
  vin: vin.map(([address, value], i) => ({ prevTxid: 'p', prevIndex: i, address, value })),
  vout: vout.map(([address, value], index) => ({ index, address, value })),
  shielded: valueBalance === undefined ? [] : [{ pool: 'ironwood', actions: 2, valueBalance }],
})
const owns = (person: string, address: string, weight = 1) => ({ a: personId(person), b: addrId(address), weight, source: 'тест' })

test('прозрачный платёж виден, сдача платежом не считается', () => {
  const g = buildGraph([tx('a', 0, [['A', 100_000]], [['B', 60_000], ['A', 30_000]])], empty)
  assert.deepEqual(g.payments.map((p) => [p.from, p.to, p.value]), [[addrId('A'), addrId('B'), 60_000]])
})

test('полностью закрытая транзакция ни с кем не связана', () => {
  const g = buildGraph([tx('z', 0, [], [], 10_000)], { ...empty, claims: [owns('player', 'P')] })
  assert.ok(g.nodes.some((n) => n.id === sealedId('z')))
  assert.equal(g.payments.length, 0)
  assert.equal(trace(g, sealedId('z'), personId('player')).confidence, 0)
})

const hide = (id: string, from: string, at = 0, v = 4_000_000) => tx(id, at, [[from, v + 10_000]], [], -v)
const cash = (id: string, to: string, at: number, v: number) => tx(id, at, [], [[to, v]], v + 10_000)
const matched = (txs: TimedTx[]) => buildGraph(txs, empty).links.filter((l) => l.reasons[0].rule === 'amount-match')

test('спрятал и вывел ту же сумму: связь есть, со временем слабеет', () => {
  assert.equal(matched([hide('s', 'P'), cash('c', 'D', DAY / 2, 3_980_000)])[0].confidence.toFixed(2), '0.80')
  assert.equal(matched([hide('s', 'P'), cash('c', 'D', 5 * DAY, 3_980_000)])[0].confidence.toFixed(2), '0.56')
})

test('другая сумма, большая сумма или вывод раньше входа связи не дают', () => {
  assert.equal(matched([hide('s', 'P'), cash('c', 'D', DAY, 1_500_000)]).length, 0)
  assert.equal(matched([hide('s', 'P'), cash('c', 'D', DAY, 4_100_000)]).length, 0)
  assert.equal(matched([hide('s', 'P', 2 * DAY), cash('c', 'D', DAY, 3_980_000)]).length, 0)
})

test('два похожих входа делят уверенность', () => {
  const links = matched([hide('s1', 'P'), hide('s2', 'Q'), cash('c', 'D', DAY, 3_980_000)])
  assert.deepEqual(links.map((l) => l.confidence.toFixed(2)), ['0.40', '0.40'])
})

test('адреса, потраченные вместе, связываются', () => {
  const g = buildGraph([tx('a', 0, [['A', 1], ['B', 1]], [['C', 1]])], empty)
  assert.equal(g.links[0].confidence.toFixed(2), '0.95')
})

test('возражение ослабляет только ту улику, против которой направлено', () => {
  const claim = (weight: number, source: string) => ({ ...owns('player', 'P', weight), source })
  const g = buildGraph([], {
    ...empty,
    claims: [claim(0.8, 'письмо'), claim(0.5, 'свидетель')],
    refutations: [{ a: personId('player'), b: addrId('P'), against: 'письмо', weight: 0.5 }],
  })
  assert.equal(g.links[0].confidence.toFixed(2), '0.70')
})

test('два клиента одного поставщика не связаны', () => {
  const g = buildGraph([tx('a', 0, [['A', 9]], [['S', 5]]), tx('b', 0, [['B', 9]], [['S', 5]])], empty)
  assert.equal(trace(g, addrId('A'), addrId('B')).confidence, 0)
  assert.equal(trace(g, addrId('A'), addrId('S')).confidence, 1)
})

const note = { pool: 'ironwood' as const, index: 0, value: 5, recipient: 'uD', memo: 'доля' }

test('ключ открывает свои операции и не трогает чужие', () => {
  const disclosure: Disclosure = {
    transparentAddresses: ['P', 'неиспользованный'],
    txs: [{ txid: 'z1', notes: [{ ...note, direction: 'outgoing' }] }, { txid: 'z2', notes: [] }],
  }
  const g = buildGraph([tx('t', 0, [['V', 9]], [['P', 5]]), tx('z1', 0, [], [], 1), tx('z2', 0, [], [], 1)], {
    ...empty,
    keys: [{ person: 'player', disclosure }],
  })
  const opened = g.nodes.flatMap((n) => (n.kind === 'sealed' ? [[n.txid, n.opened]] : []))
  assert.deepEqual(opened, [['z1', true], ['z2', false]])
  assert.equal(g.payments.find((p) => p.source === 'key')?.memo, 'доля')
  assert.ok(!g.nodes.some((n) => n.id === addrId('неиспользованный')))
  assert.equal(trace(g, addrId('V'), personId('player')).confidence, 0.95)
})

test('ключ не открывает ещё не показанную операцию', () => {
  const disclosure: Disclosure = { transparentAddresses: [], txs: [{ txid: 'later', notes: [{ ...note, direction: 'incoming' }] }] }
  const g = buildGraph([], { ...empty, keys: [{ person: 'player', disclosure }] })
  assert.equal(g.payments.length, 0)
})

test('счёт на бирже сам по себе не доказывает, что туда пришли деньги жертвы', () => {
  const txs = [tx('v', 0, [['V', 9]], [['P', 5]])]
  const g = buildGraph(txs, { ...empty, claims: [owns('player', 'P'), owns('player', 'E')] })
  assert.equal(trace(g, addrId('V'), personId('player')).confidence, 1)
  assert.equal(trace(g, addrId('V'), addrId('E')).confidence, 0)
})

test('кому платили: адреса одного владельца считаются вместе, свои помечаются', () => {
  const g = buildGraph([
    tx('1', 0, [['A', 9]], [['S', 5]]), tx('2', 0, [['B', 9]], [['S', 5]]),
    tx('3', 0, [['A', 9]], [['D', 5]]), tx('4', 0, [['A', 9], ['B', 9], ['D', 9]], [['T', 5]]),
  ], empty)
  assert.deepEqual(payees(g, 'A').map((p) => [p.address, p.count, p.own]), [['S', 2, false], ['D', 1, true], ['T', 1, false]])
})

test('шаг виден, только когда выполнены все его факты', () => {
  const s = (id: string, storyTime: string, when: string[]): Step => ({ id, batch: 1, kind: 'send', from: 'a', storyTime, when })
  const steps: Step[] = [
    s('поздний', '2026-03-02T00:00:00Z', ['x:1']), s('ранний', '2026-03-01T00:00:00Z', ['x:1']), s('нет', '2026-03-01T00:00:00Z', ['x:1', 'y:2']),
    { id: 'пополнение', batch: 1, kind: 'fund', from: 'a', to: [], hidden: true },
  ]
  assert.deepEqual(visibleSteps(steps, new Set(['x:1'])).map((x) => x.id), ['ранний', 'поздний'])
})

test('memo считается в байтах', () => {
  assert.equal(checkMemo('ы'.repeat(256)), null)
  assert.match(checkMemo('ы'.repeat(257))!, /514/)
})
