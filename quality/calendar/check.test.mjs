import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { HUNT_DAYS } from '../../src/game/content.ts'
import { auditCalendar } from './audit.mjs'

process.env.WALLETS_DIR = '/dev/null'
const { loadData, source } = await import('../../src/cli/data.ts')
assert.equal(source, 'recorded')
const data = loadData()
const baseline = JSON.parse(readFileSync(new URL('baseline.json', import.meta.url), 'utf8'))
const check = (changes = {}) => auditCalendar({ data, huntDays: HUNT_DAYS, baseline, ...changes })
const storyTime = (id) => data.steps.find((step) => step.id === id).storyTime

function withDates(dates) {
  return {
    ...data,
    steps: data.steps.map((step) => Object.hasOwn(dates, step.id) ? { ...step, storyTime: dates[step.id] } : step),
  }
}

test('все реальные ветки проходят с актуальной базой долга', () => {
  const report = check()
  assert.deepEqual(report.known, baseline)
  assert.equal(report.routeCount, 76)
})

test('UTC требует явного нулевого смещения и настоящей календарной даты', () => {
  const explicitUtc = new Date(storyTime('t1_shop')).toISOString().replace(/Z$/, '+00:00')
  assert.doesNotThrow(() => check({ data: withDates({ t1_shop: explicitUtc }) }))
  for (const invalid of ['2026-01-30T16:40:00', '2026-01-30T16:40:00+05:00', '2026-02-30T16:40:00Z']) {
    assert.throws(() => check({ data: withDates({ t1_shop: invalid }) }), /t1_shop.*UTC/)
  }
})

test('день ограбления входит в HUNT_DAYS и совпадает у всех вариантов loot', () => {
  const day = new Date(storyTime('t2_loot_same')).toISOString().slice(0, 10)
  const otherDays = HUNT_DAYS.target2.filter((option) => option !== day)
  const missing = { ...HUNT_DAYS, target2: otherDays }
  assert.throws(() => check({ huntDays: missing }), /t2_loot_same.*отсутствует в HUNT_DAYS/)
  assert.throws(() => check({ data: withDates({ t2_loot_fresh: otherDays[0] + 'T11:40:00Z' }) }),
    /t2_loot_fresh.*должны совпадать по дню/)
})

test('ритм выводится из платежей поставщику, включая календарный день между ними', () => {
  const fixtures = withDates({
    t1_invoice_1: '2026-01-21T09:10:00Z',
    t1_invoice_2: '2026-02-04T09:05:00Z',
    t1_invoice_3: '2026-02-18T09:12:00Z',
    t1_loot: '2026-03-10T09:20:00Z',
  })
  const missingClue = { ...HUNT_DAYS, target1: ['2026-03-03', '2026-03-10'] }
  assert.throws(() => check({ data: fixtures, huntDays: missingClue }),
    /target1.*день из ритма отсутствует в HUNT_DAYS: 2026-03-04/)
})

const sourceStamp = storyTime('t1_invoice_1')
const shopBefore = (seconds) => new Date(Date.parse(sourceStamp) - seconds * 1000).toISOString()
const prevIndex = data.ledger.find((tx) => tx.txid === data.txids.t1_shop).vin
  .find((input) => input.prevTxid === data.txids.t1_invoice_1).prevIndex
const allowedInversion = [...baseline, {
  rule: 'vin-order',
  source: { id: 't1_invoice_1', storyTime: sourceStamp },
  prevIndex,
  spend: { id: 't1_shop', storyTime: shopBefore(1) },
}]

test('инверсия vin блокирует проход, если оба времени не совпадают с точным исключением', () => {
  const inverted = withDates({ t1_shop: shopBefore(1) })
  assert.throws(() => check({ data: inverted }), /Новая несостыковка.*t1_invoice_1.*t1_shop/)
  assert.doesNotThrow(() => check({ data: inverted, baseline: allowedInversion }))
  assert.throws(() => check({ data: withDates({ t1_shop: shopBefore(2) }), baseline: allowedInversion }),
    /Новая несостыковка.*t1_shop[\s\S]*Запись больше не совпадает.*t1_shop/)
})

test('альтернативные ветки не образуют совместно видимую зависимость', () => {
  const prevTxid = data.txids.later_3_stay_drop
  const vout = data.ledger.find((tx) => tx.txid === prevTxid).vout[0]
  const input = { prevTxid, prevIndex: vout.index, address: vout.address, value: vout.value }
  const ledger = data.ledger.map((tx) => tx.txid === data.txids.public_fresh_drop_2
    ? { ...tx, vin: [...tx.vin, input] } : tx)
  const report = check({ data: { ...data, ledger } })
  assert.equal(report.edgeCount, check().edgeCount)
  assert.deepEqual(report.known, baseline)
})

test('снятый долг требует удалить запись, после удаления календарь проходит', () => {
  assert.throws(() => check({ baseline: allowedInversion }), /Запись больше не совпадает.*t1_shop.*удалите запись/)
  assert.doesNotThrow(() => check())
})
