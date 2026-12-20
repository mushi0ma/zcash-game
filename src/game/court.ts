// Следствие и суд. Обвинения не прописаны руками: каждое это цепочка в графе.

import { addrId, KEY_OWNER, personId, trace } from '../core/graph.ts'
import { withTxs } from '../core/story.ts'
import type { CaseFile, Graph, NodeId, Rule } from '../core/types.ts'
import {
  CHARGES, DECISIONS, DISPUTE, DROP_SHARE, EVIDENCE, PROVEN, SUSPECTED,
  type ChargeId, type DecisionId, type EndingId,
} from './content.ts'
import { graphOf, skipped, stepsOf, trustOf, type GameData, type GameState } from './engine.ts'

const PLAYER = personId('player')
const EPS = 1e-9
const DROP_TALKED = 'Показания дропа'
const ACCOMPLICE_TALKED = 'Показания сообщника'
const LETTERS = ['Переписка с первой жертвой', 'Переписка со второй жертвой']

export interface Charge {
  id: ChargeId
  name: string
  confidence: number
  status: 'proven' | 'suspected' | 'none'
  /** Цепочка узлов, которую стоит подсветить на графе. */
  path: NodeId[]
}

export const DISPUTE_RESULTS = ['ok', 'weak', 'caught'] as const
export type DisputeResult = (typeof DISPUTE_RESULTS)[number]

export interface Verdict {
  charges: Charge[]
  years: number
  money: {
    /** Украдено у жертв. */
    stolen: number
    /** Дошло до точки вывода. Кто выводит неделями, успевает вывести не всё. */
    out: number
    /** Следствие доказало, куда ушли деньги. */
    found: boolean
    /** Осталось у игрока: без доли дропа. Если деньги нашли, их забирают. */
    kept: number
  }
  /** До выбора защиты и при молчании результата нет. */
  disputeResult: DisputeResult | null
  /** Защита отрицала то, что ключ уже показал. Срок вырос. */
  caught: boolean
  ending: EndingId
}

/** Улика, которую можно оспорить. a и b это связь на графе. */
export interface Dispute {
  id: string
  kind: 'amount' | 'common' | 'exchange' | 'witness' | 'mule' | 'marat' | 'timur' | 'key'
  text: string
  a: NodeId
  b: NodeId
}

/** Как далеко продвинулось следствие, пока имя ещё неизвестно. Все числа от 0 до 1. */
export interface Progress {
  /** Оба эпизода сделал один человек. */
  linked: number
  /** Деньги жертв прослежены до точки вывода. */
  traced: number
  /** Владелец денег назван по имени. */
  named: number
}

export function progress(s: GameState, d: GameData): Progress {
  const g = graph(s, d, policeFile(d))
  const [first, second] = d.cast.player_main.taddrs.map(addrId)
  const exit = s.choices.dest && addrId(d.cast[s.choices.dest].taddrs[0])
  const meet = trace(g, first, second).confidence
  return {
    // На новом адресе эпизоды связывает общая транзакция или общая точка вывода.
    linked: s.choices.receive === 'same' ? 1 : Math.max(meet, exit ? trace(g, first, exit).confidence * trace(g, second, exit).confidence : 0),
    traced: exit ? fromVictims(g, d, exit).confidence : 0,
    named: fromVictims(g, d, PLAYER).confidence,
  }
}

/** Что следствие знает во втором акте: заявления жертв, данные биржи и банка. */
export function policeFile(d: GameData): CaseFile {
  const claim = (person: string, address: string, weight: number, source: string) => ({
    a: personId(person), b: addrId(address), weight, source,
  })
  return {
    claims: [
      claim('target1', d.cast.target1.taddrs[0], 1, 'Заявление потерпевшего'),
      claim('target2', d.cast.target2.taddrs[0], 1, 'Заявление потерпевшего'),
      claim('player', d.cast.exchange.taddrs[0], EVIDENCE.exchange, 'Данные биржи'),
      claim('drop', d.cast.drop.taddrs[0], EVIDENCE.dropIdentity, 'Данные биржи'),
    ],
    keys: [],
    refutations: [],
  }
}

function chosenDispute(s: GameState, d: GameData) {
  return s.dispute === null ? undefined : disputable(s, d).find(x => x.id === s.dispute)
}

/** Материалы суда вместе с тем, что оспорила защита. */
export function courtFile(s: GameState, d: GameData, withKey: boolean): CaseFile {
  const file = evidence(s, d, withKey)
  const x = chosenDispute(s, d)
  if (x && x.result !== 'caught') file.refutations.push({ a: x.a, b: x.b, against: x.text, weight: x.strength })
  return file
}

/** Что может оспорить защита и чем это кончится. Исход игроку заранее не показываем. */
export function disputable(s: GameState, d: GameData): (Dispute & { strength: number; result: DisputeResult })[] {
  const g = graph(s, d, evidence(s, d, true))
  const mine = new Set(d.cast.player_main.taddrs.map(addrId))
  const used = new Set(g.payments.flatMap((p) => [p.from, p.to]))
  // Только то, что показал ключ: без показаний и совпадений.
  const byKey: Graph = { ...g, links: g.links.filter((l) => l.reasons.some((r) => r.rule === 'viewing-key' || r.text === KEY_OWNER)) }
  const shown = (n: NodeId) => n === PLAYER || trace(byKey, PLAYER, n).confidence > 0

  const objection = (rule: Rule, text: string): { kind: Dispute['kind']; strength: number } | null => {
    if (rule === 'amount-match') return { kind: 'amount', strength: DISPUTE.amount }
    if (rule === 'common-input') return { kind: 'common', strength: DISPUTE.commonInput }
    if (text === KEY_OWNER) return { kind: 'key', strength: DISPUTE.keyOwner }
    if (text === LETTERS[0]) return { kind: 'marat', strength: DISPUTE.letters }
    if (text === LETTERS[1]) return { kind: 'timur', strength: DISPUTE.letters }
    if (text === ACCOMPLICE_TALKED) return { kind: 'witness', strength: DISPUTE.accomplice }
    if (text === DROP_TALKED) return { kind: 'mule', strength: DISPUTE.drop }
    return rule === 'claim' ? { kind: 'exchange', strength: DISPUTE.exchange } : null
  }
  return g.links.flatMap((l) => {
    const about = [l.a, l.b].includes(PLAYER)
      ? [l.a, l.b].some((n) => used.has(n) || n.startsWith('wallet:'))
      : l.reasons.some((r) => r.rule === 'amount-match') || mine.has(l.a) || mine.has(l.b)
    return l.reasons.flatMap((r) => {
      const item = about ? objection(r.rule, r.text) : null
      if (!item) return []
      const caught = item.kind !== 'key' && shown(l.a) && shown(l.b)
      const result: DisputeResult = caught ? 'caught' : item.strength < 0.3 ? 'weak' : 'ok'
      return [{ id: `${r.text}|${l.a}|${l.b}`, text: r.text, a: l.a, b: l.b, ...item, result }]
    })
  })
}

/** Переписка, показания сообщника и дропа и, если отдан, viewing key. */
function evidence(s: GameState, d: GameData, withKey: boolean): CaseFile {
  const file = policeFile(d)
  const [first, second] = d.cast.player_main.taddrs
  const letters = (wrong: unknown[]) => Math.min(EVIDENCE.lettersMax, EVIDENCE.letters + wrong.length * EVIDENCE.lettersPerMistake)
  const say = (b: string, weight: number, source: string, a = PLAYER) => file.claims.push({ a, b: addrId(b), weight, source })

  if (!s.delegated?.includes('target1') || s.wrong.target1.length) say(first, letters(s.wrong.target1), LETTERS[0])
  if (!s.delegated?.includes('target2') || s.wrong.target2.length) {
    say(s.choices.receive === 'fresh' ? second : first, letters(s.wrong.target2), LETTERS[1])
  }
  say(first, accompliceWeight(s), ACCOMPLICE_TALKED)
  say(d.cast.accomplice.shielded, 1, 'Сообщник назвал свой адрес', personId('accomplice'))

  const drop = d.cast.drop.taddrs[0]
  if (s.choices.dest === 'drop' && fromVictims(graph(s, d, file), d, addrId(drop)).confidence >= EVIDENCE.dropFoundAt)
    say(drop, EVIDENCE.dropTestimony, DROP_TALKED)

  if (withKey && (s.choices.key === 'full' || s.choices.key === 'incoming'))
    file.keys.push({ person: 'player', disclosure: d.disclose(s.choices.key) })
  return file
}

function accompliceWeight(s: GameState) {
  const base = trustOf(s) < EVIDENCE.angryBelow ? EVIDENCE.accompliceAngry : EVIDENCE.accomplice
  const regular = (s.delegated ?? []).filter(target => target !== s.pact).length
  const penalty = s.pact && s.choices.key === 'refuse' ? EVIDENCE.brokenPact : 0
  return base + regular * EVIDENCE.perDelegation + penalty
}
const graph = (s: GameState, d: GameData, file: CaseFile) => graphOf(stepsOf(s, d), file, d)

function fromVictims(g: Graph, d: GameData, to: NodeId) {
  return ['target1', 'target2']
    .map((v) => trace(g, addrId(d.cast[v].taddrs[0]), to))
    .reduce((a, b) => (b.confidence > a.confidence ? b : a))
}

function charges(s: GameState, d: GameData, file: CaseFile): Charge[] {
  const g = graph(s, d, file)
  const charge = (id: ChargeId, confidence: number, path: NodeId[]): Charge => ({
    id, name: CHARGES[id].name, confidence, path,
    status: confidence >= PROVEN - EPS ? 'proven' : confidence >= SUSPECTED - EPS ? 'suspected' : 'none',
  })
  const fraud = (id: ChargeId, victim: string) => {
    const t = trace(g, addrId(d.cast[victim].taddrs[0]), PLAYER)
    return charge(id, t.confidence, t.path)
  }

  // Отмывание: деньги жертв дошли до точки вывода, и отправил их туда игрок.
  const exit = s.choices.dest ? addrId(d.cast[s.choices.dest].taddrs[0]) : null
  const money = exit ? fromVictims(g, d, exit) : { confidence: 0, path: [] }
  const hand = exit ? trace(g, PLAYER, exit) : { confidence: 0, path: [] }

  // Сговор: показания сообщника и найденного дропа, плюс перевод сообщнику, если ключ его открыл.
  const share = trace(g, PLAYER, addrId(d.cast.accomplice.shielded))
  const word = (source: string) => {
    const c = file.claims.find((c) => c.source === source)
    return c ? c.weight * file.refutations.reduce((k, r) => (r.against === source ? k * (1 - r.weight) : k), 1) : 0
  }
  const silence = (1 - word(ACCOMPLICE_TALKED)) * (1 - word(DROP_TALKED))

  return [
    fraud('fraud1', 'target1'),
    fraud('fraud2', 'target2'),
    charge('laundering', money.confidence * hand.confidence, money.path),
    charge('group', 1 - silence * (1 - share.confidence), share.path),
  ]
}

export function judge(s: GameState, d: GameData): Verdict {
  const list = charges(s, d, courtFile(s, d, true))
  const disputeResult = chosenDispute(s, d)?.result ?? null
  const caught = disputeResult === 'caught'
  const years = list.reduce((n, c) => n + (c.status === 'proven' ? CHARGES[c.id].years : 0), 0) + (caught ? DISPUTE.caughtYears : 0)
  const laundering = (l: Charge[]) => l.find((c) => c.id === 'laundering')!.status === 'proven'
  const flow = flows(s, d)
  const found = laundering(list)
  const kept = found ? 0 : Math.round(flow.out * (s.choices.dest === 'drop' ? 1 - DROP_SHARE : 1))
  const money = { ...flow, found, kept }

  const keyGiven = s.choices.key !== 'refuse'
  const ending: EndingId = laundering(charges(s, d, courtFile(s, d, false)))
    ? 'needless'
    : laundering(list) ? 'full' : keyGiven ? 'partial' : 'closed'
  return { charges: list, years, money, disputeResult, caught, ending }
}

function flows(s: GameState, d: GameData) {
  const txs = withTxs(stepsOf(s, d), d.txids, d.ledger)
  const paid = (to: string[]) => txs.flatMap((t) => t.vout).reduce((n, o) => n + (o.address && to.includes(o.address) ? o.value : 0), 0)
  return { stolen: paid(d.cast.player_main.taddrs), out: s.choices.dest ? paid(d.cast[s.choices.dest].taddrs) : 0 }
}

export interface Lesson {
  /** Одно решение или связка, если по отдельности они ничего не меняют. */
  decisions: { id: DecisionId; chosen: string }[]
  /** На сколько лет можно сократить срок относительно yearsWithoutDispute. */
  yearsSaved: number
}

interface LessonSummary {
  yearsWithoutDispute: number
  lessons: Lesson[]
}

/**
 * Какие решения подвели игрока: сравниваем приговор со всеми другими прохождениями
 * и берём те, что легче и отличаются наименьшим числом решений. Защиту не учитываем:
 * в другом прохождении были бы другие улики.
 */
export function lessonSummary(s: GameState, d: GameData): LessonSummary {
  // Перебор занимает больше кадра, а экран может спрашивать view() часто.
  const done = known.get(d) ?? new Map<string, LessonSummary>()
  known.set(d, done)
  const key = JSON.stringify([s.choices, s.wrong, s.delegated, s.pact])
  if (!done.has(key)) done.set(key, findLessons({ ...s, dispute: null }, d))
  return done.get(key)!
}
const known = new WeakMap<GameData, Map<string, LessonSummary>>()

function findLessons(s: GameState, d: GameData): LessonSummary {
  const yearsWithoutDispute = judge(s, d).years
  const found = new Map<string, Lesson>()
  for (const choices of complete({})) {
    const yearsSaved = yearsWithoutDispute - judge({ ...s, choices }, d).years
    // Вопрос, который в другом прохождении не задали, это следствие, а не отдельное решение.
    const decisions = (Object.entries(s.choices) as [DecisionId, string][])
      .filter(([id, o]) => choices[id] !== undefined && choices[id] !== o)
      .map(([id, chosen]) => ({ id, chosen }))
    const key = decisions.map((x) => x.id).join()
    if (yearsSaved > (found.get(key)?.yearsSaved ?? 0)) found.set(key, { decisions, yearsSaved })
  }
  const least = Math.min(...[...found.values()].map((l) => l.decisions.length))
  const top = [...found.values()].filter((l) => l.decisions.length === least).sort((a, b) => b.yearsSaved - a.yearsSaved)
  return { yearsWithoutDispute, lessons: least > 1 ? top.slice(0, 1) : top }
}

/** Все способы ответить на вопросы, которые при этих ответах ещё открыты. */
export function complete(c: GameState['choices']): GameState['choices'][] {
  const kept = Object.fromEntries(Object.entries(c).filter(([k]) => !skipped(k as DecisionId, c)))
  const open = (Object.keys(DECISIONS) as DecisionId[]).find((id) => !(id in kept) && !skipped(id, kept))
  if (!open) return [kept]
  return Object.keys(DECISIONS[open].options).flatMap((o) => complete({ ...kept, [open]: o }))
}
