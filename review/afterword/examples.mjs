// Offline snapshots for the review page. Run this file with --write to refresh them.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { act, projectScene, view } from '../../src/game/engine.ts'
import { sceneAt } from '../../src/game/scenes.ts'

process.env.WALLETS_DIR = '/dev/null'
const { loadData, source } = await import('../../src/cli/data.ts')
assert.equal(source, 'recorded')
const data = loadData()
const frame = state => projectScene(view(state, data))
const move = (state, action) => act(state, action, data).state

function ending(expected, choices, challengeAmount = false) {
  const defense = sceneAt('defense', data, choices)
  const item = challengeAmount ? view(defense, data).disputes[0] : null
  if (challengeAmount) assert.equal(item.kind, 'amount')
  const court = move(defense, { type: 'dispute', id: item?.id ?? null })
  const end = frame(move(court, { type: 'continue' }))
  const { years, money, caught, charges } = end.verdict
  assert.equal(end.verdict.ending, expected)
  assert.equal(money.found, expected === 'full' || expected === 'needless')
  assert.equal(money.kept > 0, !money.found)
  return {
    years, baseline: end.yearsWithoutDispute, kept: money.kept, found: money.found, caught,
    evidence: end.challenged ? end.challenged.index + 1 : null,
    proven: charges.filter(c => c.status === 'proven').map(c => c.id),
    weakened: end.challenged?.weakened ?? [],
  }
}

const endings = {
  full: ending('full', { receive: 'same', dest: 'drop', hide: 'together', key: 'full', account: 'stay', cash: 'now' }, true),
  partial: ending('partial', { receive: 'same', dest: 'exchange', hide: 'together', key: 'incoming', cash: 'now' }, true),
  closed: ending('closed', { receive: 'fresh', dest: 'drop', hide: 'separate', key: 'refuse', cash: 'later' }),
  needless: ending('needless', { receive: 'same', dest: 'exchange', hide: 'public', key: 'refuse' }),
}

// Each example starts before the first wrong letter, with a fresh attempt counter.
function mistake(reason, address, amount, day) {
  const state = sceneAt(reason === 'own' ? 'hunt:target2' : 'hunt:target1', data)
  const before = frame(state)
  const { addresses } = before.hunt.labels
  const id = label => Object.keys(addresses).find(a => addresses[a] === label)
  const failed = move(state, { type: 'attack', as: id(address), amount, day })
  const after = frame(failed)
  assert.equal(after.hunt.tried[0].reason, reason)
  const result = {
    trustBefore: before.trust, trustAfter: after.trust, attemptsLeft: after.hunt.triesLeft,
    address, day, amount,
  }
  if (reason !== 'own') return result

  // The second shared input only appears when the player opens A4 after the mistake.
  const first = move(failed, { type: 'link', a: id('A1'), b: id('A4') })
  const opened = move(first, { type: 'open', address: id('A4') })
  const { hunt } = frame(move(opened, { type: 'link', a: id('A4'), b: id('A2') }))
  assert.equal(hunt.linked.length, 2)
  assert.ok(!hunt.payees.some(p => p.address === id(address)))
  const links = hunt.linked.map(pair => {
    const tx = hunt.txs.find(t => pair.every(a => t.from.includes(a)))
    return { tx: hunt.labels.transactions[tx.txid], inputs: tx.from.map(a => hunt.labels.addresses[a]) }
  })
  return { ...result, links }
}

const errors = {
  day: mistake('day', 'A2', 800000, '2026-02-23'),
  own: mistake('own', 'A2', 600000, '2026-03-02'),
  amount: mistake('amount', 'A2', 300000, '2026-02-23'),
  stranger: mistake('stranger', 'A3', 300000, '2026-02-23'),
}

const file = new URL('examples.json', import.meta.url)
const samples = { endings, errors }
if (process.argv[2] === '--write') writeFileSync(file, JSON.stringify(samples, null, 2) + '\n')
assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), samples)
console.log('Recorded data matches all four endings and four first mistakes.')
