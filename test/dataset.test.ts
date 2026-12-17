import assert from 'node:assert/strict'
import { webcrypto } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { loadData, source } from '../src/cli/data.ts'
import { DATASET_FILES, datasetPayload, parseDataJson, parseDataset, validateDisclosure } from '../src/game/dataset.ts'

const files = DATASET_FILES.map(name => parseDataJson(readFileSync(new URL(`../data/${name}.json`, import.meta.url), 'utf8'), name))
const actual = parseDataset(files)

function withFile(name: (typeof DATASET_FILES)[number], changed: unknown) {
  return DATASET_FILES.map((file, index) => file === name ? changed : files[index])
}

test('один набор данных читается CLI, а браузер получает тот же digest', async () => {
  const data = loadData()
  assert.equal(Object.keys(data.txids).length, 61)
  assert.equal(data.steps.filter(s => s.hidden).length, 7)
  assert.equal(data.ledger.length, 54)
  assert.equal(actual.saved.full.txs.length, 54)
  assert.equal(actual.saved.incoming.txs.length, 54)
  const payload = datasetPayload(source, actual)
  assert.equal(payload, JSON.stringify([source, ...files]))
  const browserHash = await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode(payload))
  assert.equal(data.dataset, Buffer.from(browserHash).toString('hex'))
})

test('ошибка сценария не отражает введённые значения и отклоняет неверные роли, даты и суммы', () => {
  const marker = 'исходное значение должно остаться в файле'
  const badJson = () => parseDataJson(`unquoted: ${marker}`, 'scenario')
  const first = actual.steps.find(s => s.kind === 'tsend')
  assert.ok(first)
  for (const changed of [
    { from: marker }, { to: 'target1:t999' }, { when: [marker] }, { storyTime: marker },
    { storyTime: '2026-02-30T08:00:00Z' }, { storyTime: '2026-03-03T09:20:00+00:00' },
    { taz: '0.003000001' }, { batch: 1.5 },
  ]) {
    const steps = actual.steps.map(s => s === first ? { ...s, ...changed } : s)
    assert.throws(() => parseDataset(withFile('scenario', steps)), { message: /^scenario\.json:/u })
  }
  assert.throws(badJson, { message: 'scenario.json: некорректный JSON' })
  assert.throws(() => parseDataset(withFile('scenario', actual.steps.map(s => s === first ? { ...s, from: marker } : s))), (error) => {
    assert.ok(error instanceof Error)
    assert.ok(!error.message.includes(marker))
    return true
  })
  const { accomplice, ...withoutAccomplice } = actual.cast
  assert.ok(accomplice)
  assert.throws(() => parseDataset(withFile('cast', withoutAccomplice)), { message: /^cast\.json:/u })
})

test('служебные пополнения не подменяют видимые ID, а пролог принимает только закрытые транзакции', () => {
  const fund = actual.steps.find(s => s.kind === 'fund')
  const publicTx = actual.ledger.find(t => t.vin.length > 0)
  const share = actual.txids.accomplice_share
  assert.ok(fund && publicTx && share)
  const wrongId = actual.ledger.map(t => t.txid === share ? { ...t, txid: actual.txids[fund.id] } : t)
  assert.throws(() => parseDataset(withFile('ledger', wrongId)), { message: /^ledger\.json: набор транзакций/u })

  const open = actual.ledger.map(t => t.txid === share ? { ...t, vin: publicTx.vin } : t)
  assert.throws(() => parseDataset(withFile('ledger', open)), { message: /^ledger\.json: в прологе/u })
  const same = { ...actual.txids, accomplice_asks: share }
  assert.throws(() => parseDataset(withFile('txids', same)), { message: /^txids\.json:/u })
  const badAmount = actual.ledger.map(t => t === publicTx ? { ...t, fee: -0.25 } : t)
  assert.throws(() => parseDataset(withFile('ledger', badAmount)), { message: /^ledger\.json: неверная публичная/u })
})

test('ключ просмотра не подмешивает адрес нового счёта или другого персонажа', () => {
  for (const kind of ['full', 'incoming'] as const) {
    for (const role of ['player_new', 'target1']) {
      const original = actual.saved[kind]
      const changed = { ...original, transparentAddresses: [...original.transparentAddresses, actual.cast[role].taddrs[0]] }
      assert.throws(() => validateDisclosure(changed, kind, actual), { message: /^disclosures\.json: адреса/u })
      assert.throws(() => parseDataset(withFile('disclosures', { ...actual.saved, [kind]: changed })), { message: /^disclosures\.json: адреса/u })
    }
  }
})

test('обе расшифровки охватывают реестр, а записка относится к существующему действию пула', () => {
  const { full, incoming } = actual.saved
  const missing = { ...full, txs: full.txs.slice(1) }
  assert.throws(() => parseDataset(withFile('disclosures', { full: missing, incoming })), { message: /^disclosures\.json: расшифровка full/u })
  const received = incoming.txs.find(t => t.notes.length > 0)
  assert.ok(received)
  for (const change of [{ index: Number.MAX_SAFE_INTEGER }, { direction: 'outgoing' }]) {
    const txs = incoming.txs.map(t => t === received ? { ...t, notes: t.notes.map(n => ({ ...n, ...change })) } : t)
    assert.throws(() => parseDataset(withFile('disclosures', { full, incoming: { ...incoming, txs } })), { message: /^disclosures\.json: недопустимая записка/u })
  }
})

test('исходящая записка не открывается как входящая, даже при одновременной подмене обеих копий', () => {
  for (const id of ['accomplice_share', 't3_sealed_1']) {
    const saved = structuredClone(actual.saved)
    const source = saved.full.txs.find(tx => tx.txid === actual.txids.accomplice_share)
    const sent = source?.notes.find(n => n.direction === 'outgoing')
    const target = saved.incoming.txs.find(tx => tx.txid === actual.txids[id])
    const full = saved.full.txs.find(tx => tx.txid === actual.txids[id])
    assert.ok(sent && target && full)
    const fake = { ...sent, direction: 'incoming' as const, recipient: actual.cast.player_main.shielded }
    target.notes.push(fake)
    const parse = () => parseDataset(withFile('disclosures', saved))
    assert.throws(parse, /disclosures\.json/u)
    full.notes = [fake]
    assert.throws(parse, /disclosures\.json/u)
  }
})

test('записки сверяются по операции, пулу и индексу независимо от порядка данных', () => {
  const reversed = structuredClone(actual.saved)
  reversed.incoming.txs.reverse()
  for (const tx of reversed.full.txs) tx.notes.reverse()
  assert.doesNotThrow(() => parseDataset(withFile('disclosures', reversed)))

  for (const field of ['value', 'memo', 'recipient', 'index', 'missing'] as const) {
    const saved = structuredClone(actual.saved)
    const tx = saved.incoming.txs.find(t => t.notes.length)
    assert.ok(tx)
    const n = tx.notes[0]
    if (field === 'missing') tx.notes = []
    if (field === 'value') n.value++
    if (field === 'memo') n.memo = 'подмена'
    if (field === 'recipient') n.recipient = actual.cast.player_new.shielded
    if (field === 'index') n.index = n.index === 0 ? 1 : 0
    assert.throws(() => parseDataset(withFile('disclosures', saved)), /disclosures\.json/u, field)
    assert.throws(() => validateDisclosure(saved.incoming, 'incoming', actual), /disclosures\.json/u, field)
  }
})

test('записка сдачи другого счёта недоступна полному ключу исходного счёта', () => {
  const saved = structuredClone(actual.saved)
  const step = actual.steps.find(s => s.from === 'player_new' && s.kind === 'send')
  const change = saved.full.txs.flatMap(t => t.notes).find(n => n.direction === 'internal')
  assert.ok(step && change)
  const tx = saved.full.txs.find(t => t.txid === actual.txids[step.id])
  assert.ok(tx)
  tx.notes.push({ ...change, index: 0 })
  assert.throws(() => parseDataset(withFile('disclosures', saved)), /disclosures\.json/u)
})

test('пропавшая внутренняя записка не может изменить приговор при том же журнале v2', () => {
  const saved = structuredClone(actual.saved)
  const tx = saved.full.txs.find(t => t.txid === actual.txids.now_tog_stay_drop)
  assert.ok(tx && tx.notes.length && tx.notes.every(n => n.direction === 'internal'))
  tx.notes = []
  assert.throws(() => validateDisclosure(saved.full, 'full', actual), /disclosures\.json/u)
  assert.throws(() => parseDataset(withFile('disclosures', saved)), /disclosures\.json/u)
})

test('для того же набора данных WASM не может изменить порядок открытых операций', () => {
  for (const kind of ['full', 'incoming'] as const) {
    const original = actual.saved[kind]
    assert.deepEqual(validateDisclosure(structuredClone(original), kind, actual), original)
  }
  const live = structuredClone(actual.saved.full)
  live.txs.reverse()
  assert.throws(() => validateDisclosure(live, 'full', actual), /disclosures\.json/u)
})
