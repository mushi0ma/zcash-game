import { checkMemo } from '../core/memo.ts'
import type { Disclosure, Note, Pool, PublicTx, Step } from '../core/types.ts'
import { DECISIONS, HUNT_DAYS, TARGETS, TIME } from './content.ts'
import type { Cast, KeyKind } from './engine.ts'

export const DATASET_FILES = ['scenario', 'txids', 'ledger', 'cast', 'disclosures'] as const
type DatasetFile = (typeof DATASET_FILES)[number]
type Dataset = { steps: Step[]; txids: Record<string, string>; ledger: PublicTx[]; cast: Cast; saved: Record<KeyKind, Disclosure> }

const id = (value: unknown): value is string => typeof value === 'string' && /^[a-z][a-z0-9_]*$/u.test(value)
const txid = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value)
const transparent = (value: unknown): value is string => typeof value === 'string' && /^t[1-9A-HJ-NP-Za-km-z]{34}$/u.test(value)
const shielded = (value: unknown): value is string => typeof value === 'string' && /^u[a-z0-9]+$/u.test(value)
const uint = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
const pool = (value: unknown): value is Pool => value === 'sapling' || value === 'orchard' || value === 'ironwood'
const memo = (value: unknown): value is string => typeof value === 'string' && checkMemo(value) === null
const unique = <T>(values: readonly T[]) => new Set(values).size === values.length
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const arrayOf = <T>(value: unknown, check: (item: unknown) => item is T): value is T[] => Array.isArray(value) && value.every(check)
const targetRoles = Object.keys(TARGETS)
const transparentRoles = ['target1', 'target2', ...Object.keys(DECISIONS.dest.options)]
const castRoles = [...targetRoles, ...Object.keys(DECISIONS.dest.options), 'player_main', 'player_new', 'accomplice']
const facts = new Set([
  ...targetRoles.map(role => `met:${role}`), ...Object.keys(HUNT_DAYS).map(role => `robbed:${role}`), 'asked:key',
  ...Array.from({ length: TIME.max }, (_, index) => `cashouts:${index + 1}`),
  ...Object.entries(DECISIONS).flatMap(([decision, { options }]) => Object.keys(options).map(option => `${decision}:${option}`)),
])
const fact = (value: unknown): value is string => typeof value === 'string' && facts.has(value)

function bad(file: DatasetFile, reason: string): never {
  throw new Error(`${file}.json: ${reason}`)
}

export function parseDataJson(text: string, file: DatasetFile): unknown {
  try {
    return JSON.parse(text)
  } catch (error) {
    if (error instanceof SyntaxError) bad(file, 'некорректный JSON')
    throw error
  }
}

function storyTime(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/u.test(value)) return false
  const time = new Date(value)
  return Number.isFinite(time.getTime()) && time.toISOString().replace('.000Z', 'Z') === value
}

function zatoshi(value: unknown): number | null {
  if (typeof value !== 'string') return null
  const parts = /^(\d{1,8})(?:\.(\d{1,8}))?$/u.exec(value)
  if (!parts) return null
  const amount = Number(parts[1] + (parts[2] ?? '').padEnd(8, '0'))
  return Number.isSafeInteger(amount) && amount > 0 ? amount : null
}

function step(value: unknown): value is Step {
  if (!record(value) || !id(value.id) || !uint(value.batch) || typeof value.from !== 'string') return false
  if (value.kind === 'fund') {
    return value.hidden === true && Array.isArray(value.to) && value.to.length > 0 && value.to.every(to => typeof to === 'string')
  }
  if (value.hidden !== undefined || !storyTime(value.storyTime) || !arrayOf(value.when, fact) ||
      !value.when.length || !unique(value.when) || !(value.memo === undefined || memo(value.memo))) return false
  if (value.kind === 'shield') return value.to === undefined && value.taz === undefined
  return (value.kind === 'send' || value.kind === 'tsend') && typeof value.to === 'string' &&
    (zatoshi(value.taz) !== null || (value.kind === 'tsend' && value.taz === 'all'))
}

function role(value: unknown): value is Cast[string] {
  return record(value) && shielded(value.shielded) && arrayOf(value.taddrs, transparent)
}

function isCast(value: unknown): value is Cast {
  if (!record(value) || !Object.entries(value).every(([name, entry]) => id(name) && role(entry))) return false
  return castRoles.every(name => Object.hasOwn(value, name)) && transparentRoles.every(name => {
    const entry = value[name]
    return role(entry) && entry.taddrs.length > 0
  }) && role(value.player_main) && value.player_main.taddrs.length >= 2
}

function roleRef(value: string, cast: Cast, kind: 'account' | 'transparent' | 'recipient'): boolean {
  const parts = /^([a-z][a-z0-9_]*)(?::t([1-9]\d*|))?$/u.exec(value)
  if (!parts || !Object.hasOwn(cast, parts[1])) return false
  const nth = parts[2]
  return nth === undefined
    ? kind !== 'transparent'
    : kind !== 'account' && Number(nth || '1') <= cast[parts[1]].taddrs.length
}

function hasRoles(s: Step, cast: Cast): boolean {
  if (s.kind === 'fund') {
    return roleRef(s.from, cast, 'account') && s.to.every(to => {
      const parts = to.split('=')
      return parts.length === 2 && roleRef(parts[0], cast, 'recipient') && zatoshi(parts[1]) !== null
    })
  }
  if (s.kind === 'send') return roleRef(s.from, cast, 'account') && s.to !== undefined && roleRef(s.to, cast, 'recipient')
  return s.from.split('+').every(from => roleRef(from, cast, 'transparent')) &&
    (s.kind === 'shield' || s.to !== undefined && roleRef(s.to, cast, 'transparent'))
}

function input(value: unknown): value is PublicTx['vin'][number] {
  return record(value) && txid(value.prevTxid) && uint(value.prevIndex) && uint(value.value) && (value.address === null || transparent(value.address))
}

function output(value: unknown): value is PublicTx['vout'][number] {
  return record(value) && uint(value.index) && uint(value.value) && (value.address === null || transparent(value.address))
}

function bundle(value: unknown): value is PublicTx['shielded'][number] {
  return record(value) && pool(value.pool) && uint(value.actions) && value.actions > 0 && Number.isSafeInteger(value.valueBalance)
}

function transaction(value: unknown): value is PublicTx {
  return record(value) && txid(value.txid) && (value.height === null || uint(value.height)) &&
    (value.time === null || uint(value.time)) && (value.fee === null || uint(value.fee)) &&
    arrayOf(value.vin, input) && arrayOf(value.vout, output) && value.vout.every((item, index) => item.index === index) &&
    arrayOf(value.shielded, bundle) && unique(value.shielded.map(item => item.pool))
}

function note(value: unknown): value is Note {
  return record(value) && pool(value.pool) && uint(value.index) && uint(value.value) &&
    (value.direction === 'incoming' || value.direction === 'outgoing' || value.direction === 'internal') &&
    (value.recipient === null || shielded(value.recipient)) && (value.memo === null || memo(value.memo))
}

function revealedTx(value: unknown): value is Disclosure['txs'][number] {
  return record(value) && txid(value.txid) && arrayOf(value.notes, note)
}

type World = Omit<Dataset, 'saved'>

function readDisclosure(value: unknown, kind: KeyKind, { ledger, cast, steps, txids }: World): Disclosure {
  if (!record(value) || !arrayOf(value.transparentAddresses, transparent) || !arrayOf(value.txs, revealedTx)) {
    bad('disclosures', `неверный формат расшифровки ${kind}`)
  }
  const { transparentAddresses, txs } = value
  const addresses = new Set(transparentAddresses)
  const foreignAddress = Object.entries(cast).some(([name, role]) =>
    name !== 'player_main' && role.taddrs.some(address => addresses.has(address)))
  if (addresses.size !== transparentAddresses.length || foreignAddress || !cast.player_main.taddrs.every(address => addresses.has(address))) {
    bad('disclosures', `адреса расшифровки ${kind} не соответствуют счёту игрока`)
  }
  const publicById = new Map(ledger.map(tx => [tx.txid, tx]))
  if (txs.length !== ledger.length || !unique(txs.map(tx => tx.txid))) bad('disclosures', `расшифровка ${kind} не совпадает с реестром`)
  for (const tx of txs) {
    const found = publicById.get(tx.txid)
    if (!found) bad('disclosures', `расшифровка ${kind} не совпадает с реестром`)
    if (!unique(tx.notes.map(n => `${n.pool}/${n.index}`)) || tx.notes.some(n =>
      (kind === 'incoming' && n.direction !== 'incoming') ||
      n.index >= (found.shielded.find(item => item.pool === n.pool)?.actions ?? 0))) {
      bad('disclosures', `недопустимая записка в расшифровке ${kind}`)
    }
  }
  const notesById = new Map(txs.map(tx => [tx.txid, tx.notes]))
  for (const step of steps) {
    if (step.hidden) continue
    const notes = notesById.get(txids[step.id]) ?? []
    const sent = step.kind === 'send' && step.from === 'player_main'
    const shieldedHere = step.kind === 'shield' && step.from.split('+').every(a => a.startsWith('player_main:t'))
    // В зафиксированном сценарии полный ключ открывает каждую такую операцию, включая выводы со сдачей.
    if (kind === 'full' && (sent || shieldedHere) && !notes.length) {
      bad('disclosures', 'пропущена операция исходного счёта')
    }
    if (notes.some(n => n.direction === 'internal') && !sent && !shieldedHere) {
      bad('disclosures', 'сдача не относится к исходному счёту')
    }
    const transfer = notes.filter(n => n.direction !== 'internal')
    const received = step.kind === 'send' && step.to === 'player_main'
    const outgoing = kind === 'full' && sent && step.to && !step.to.includes(':')
    if (!received && !outgoing) {
      if (transfer.length) bad('disclosures', 'записка не относится к переводу счёта')
      continue
    }
    const note = transfer[0]
    if (transfer.length !== 1 || !step.to || note.direction !== (received ? 'incoming' : 'outgoing') ||
        note.value !== zatoshi(step.taz) || note.recipient !== cast[step.to].shielded || note.memo !== (step.memo ?? null)) {
      bad('disclosures', 'содержание записки не совпадает с переводом')
    }
  }
  return { transparentAddresses, txs }
}

function checkIncoming(full: Disclosure, incoming: Disclosure) {
  if (incoming.transparentAddresses.some(address => !full.transparentAddresses.includes(address))) {
    bad('disclosures', 'адреса полного ключа и ключа на входящие не согласованы')
  }
  // Сумма, получатель и memo уже сверены с тем же шагом сценария.
  const received = (d: Disclosure) => new Set(d.txs.flatMap(tx =>
    tx.notes.filter(n => n.direction === 'incoming').map(n => [tx.txid, n.pool, n.index].join('/'))))
  const expected = received(full)
  const actual = received(incoming)
  if (expected.size !== actual.size || [...actual].some(key => !expected.has(key))) {
    bad('disclosures', 'входящие записки двух расшифровок не согласованы')
  }
}

/** Порядок связей участвует в нумерации возражений v2. Эталон уже проверен при загрузке. */
export function validateDisclosure(value: unknown, kind: KeyKind, data: Dataset): Disclosure {
  const result = readDisclosure(value, kind, data)
  const fields = ['transparentAddresses', 'txs', 'txid', 'notes', 'pool', 'index', 'direction', 'value', 'recipient', 'memo']
  if (JSON.stringify(result, fields) !== JSON.stringify(data.saved[kind], fields)) {
    bad('disclosures', `результат WASM для ${kind} расходится с версией данных`)
  }
  return result
}

export function parseDataset(files: readonly unknown[]): Dataset {
  const [steps, txids, ledger, cast, saved] = files
  if (!isCast(cast) || !unique(Object.values(cast).flatMap(value => [...value.taddrs, value.shielded]))) {
    bad('cast', 'неверные или отсутствующие данные роли')
  }
  if (!arrayOf(steps, step) || !unique(steps.map(s => s.id)) || steps.some(s => !hasRoles(s, cast))) {
    bad('scenario', 'неверный шаг, роль, условие или дата UTC')
  }
  const visible = steps.filter(s => !s.hidden)
  for (const [victim, days] of Object.entries(HUNT_DAYS)) {
    const loot = visible.filter(s => s.when.includes(`robbed:${victim}`))
    const first = loot[0]
    const amount = zatoshi(first?.taz)
    if (!first || amount === null || !days.includes(first.storyTime.slice(0, 10)) ||
        loot.some(s => zatoshi(s.taz) !== amount || s.storyTime.slice(0, 10) !== first.storyTime.slice(0, 10))) {
      bad('scenario', 'сумма или день выплаты не согласованы с вариантами охоты')
    }
  }
  if (!isTxids(txids) || Object.keys(txids).length !== steps.length || !unique(Object.values(txids)) ||
      steps.some(s => !Object.hasOwn(txids, s.id))) bad('txids', 'набор идентификаторов не совпадает с шагами сценария')
  if (!arrayOf(ledger, transaction)) bad('ledger', 'неверная публичная транзакция')
  const byTxid = new Map(ledger.map(tx => [tx.txid, tx]))
  if (byTxid.size !== ledger.length || ledger.length !== visible.length || visible.some(s => !byTxid.has(txids[s.id]))) {
    bad('ledger', 'набор транзакций не совпадает с видимыми шагами сценария')
  }
  const prologue = ['accomplice_share', 'accomplice_asks'].map(s => byTxid.get(txids[s]))
  if (prologue.some(tx => !tx || tx.vin.length || tx.vout.length || !tx.shielded.length)) {
    bad('ledger', 'в прологе нужны две разные закрытые транзакции')
  }
  if (!record(saved)) bad('disclosures', 'нет сохранённых расшифровок')
  const data = { steps, txids, ledger, cast }
  const full = readDisclosure(saved.full, 'full', data)
  const incoming = readDisclosure(saved.incoming, 'incoming', data)
  checkIncoming(full, incoming)
  return { ...data, saved: { full, incoming } }
}

function isTxids(value: unknown): value is Record<string, string> {
  return record(value) && Object.values(value).every(txid)
}

export function datasetPayload(source: 'live' | 'recorded', { steps, txids, ledger, cast, saved }: Dataset): string {
  return JSON.stringify([source, steps, txids, ledger, cast, saved])
}
