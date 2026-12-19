// Движок игры без интерфейса. Состояние меняется только через act(), всё остальное вычисляется.
//
//   let s = newGame()
//   const v = view(s, data)            что показать
//   const { state, events } = act(s, { type: 'choose', option: 'fresh' }, data)
//
// Сохранения клиента проходят через Session. Сырой снимок не является входом движка.

import { addrId, buildGraph, cluster, payees, type TimedTx } from '../core/graph.ts'
import { visibleSteps, withTxs, type ShownStep } from '../core/story.ts'
import type { CaseFile, Disclosure, Graph, PublicTx, Step } from '../core/types.ts'
import { DECISIONS, EVIDENCE, HUNT_DAYS, MAX_TRIES, TIME, TRUST, type ChargeId, type Choices, type DecisionId, type TargetId } from './content.ts'
import { courtFile, disputable, judge, lessonSummary, policeFile, progress, type Dispute, type DisputeResult, type Lesson, type Progress, type Verdict } from './court.ts'

export { projectScene, type SceneView } from './projection.ts'

export type KeyKind = 'full' | 'incoming'
export type Cast = Record<string, { taddrs: string[]; shielded: string }>

/** Данные testnet и расшифровка. Ключи трат сюда не попадают. */
export interface GameData {
  readonly dataset: string
  steps: Step[]
  txids: Record<string, string>
  ledger: PublicTx[]
  /** Адреса персонажей. Игроку их нельзя показывать раньше времени. */
  cast: Cast
  /** Настоящая расшифровка viewing key (src/reveal). */
  disclose: (key: KeyKind) => Disclosure
}

export type Phase = 'prologue' | `hunt:${TargetId}` | DecisionId | 'defense' | 'court' | 'end'

/** Цели, которых можно обмануть. У третьей публичных платежей нет. */
export type Victim = 'target1' | 'target2'

/** Письмо жертве: от чьего имени, на какую сумму (zatoshi) и в какой день (ГГГГ-ММ-ДД). */
export interface Pitch {
  as: string
  amount: number
  day: string
}

export interface GameState {
  phase: Phase
  choices: Choices
  /** У прежних партий без поручений это поле отсутствует. */
  delegated?: Victim[]
  /** Цель, ради которой игрок обещал показать поступления. */
  pact?: Victim
  /** Неудачные письма каждой цели. */
  wrong: Record<Victim, Pitch[]>
  /** Расследование текущей цели: какие адреса игрок открыл и какие пары счёл одним владельцем. */
  board: { opened: string[]; linked: [string, string][] }
  /** Оспоренная улика. null: защита промолчала или до неё ещё не дошло. */
  dispute: string | null
}

export type Action =
  | { type: 'pattern' }
  | { type: 'delegate' }
  | { type: 'pact' }
  | { type: 'continue' }
  /** Посмотреть все платежи адреса, который уже виден. */
  | { type: 'open'; address: string }
  /** Отметить, что у двух адресов один владелец. */
  | { type: 'link'; a: string; b: string }
  /** Написать жертве от чужого имени. */
  | ({ type: 'attack' } & Pitch)
  | { type: 'choose'; option: string }
  /** Оспорить улику из view.disputes. null: ничего не оспаривать. */
  | { type: 'dispute'; id: string | null }

type Pact = { target: Victim; status: 'pending' | 'kept' | 'broken' }

export type GameEvent =
  | ({ type: 'pact' } & Pact)
  | { type: 'delegate'; target: Victim }
  | { type: 'open' }
  /** false: в открытых операциях общего входа пока нет. */
  | { type: 'link'; proven: boolean }
  | { type: 'attack'; target: Victim; result: AttackResult }
  /** Попытки кончились, игра идёт дальше. Как это объяснить игроку, решает сценарист. */
  | { type: 'out-of-tries'; target: Victim }
  | { type: 'chose'; decision: DecisionId; option: string }
  | { type: 'trust'; from: number; to: number }
  /** Изменилось время до задержания. */
  | { type: 'time'; from: number; to: number }
  /** Следствие продвинулось или потеряло след. */
  | { type: 'progress'; from: Progress; to: Progress }
  /** ok: улика ослабла. weak: почти не подействовало. caught: ключ показал, что это ложь. */
  | { type: 'dispute'; result: DisputeResult }
  | { type: 'phase'; phase: Phase }

/**
 * own: это адрес самой жертвы. stranger: ему платили один раз.
 * amount: сумма не та, что обычно. day: в этот день счёта не ждут.
 * Сообщается только первая ошибка, в этом порядке.
 */
export type AttackResult = 'ok' | 'own' | 'stranger' | 'amount' | 'day'

export const newGame = (): GameState => ({
  phase: 'prologue',
  choices: {},
  wrong: { target1: [], target2: [] },
  board: { opened: [], linked: [] },
  dispute: null,
})

function pactOf(s: GameState): Pact | null {
  if (!s.pact) return null
  const key = s.choices.key
  return { target: s.pact, status: !key ? 'pending' : key === 'refuse' ? 'broken' : 'kept' }
}

/** Доверие сообщника, 0–100. Всегда следует из решений, отдельно не хранится. */
export function trustOf(s: GameState): number {
  const key = s.choices.key
  const pact = pactOf(s)
  const bonus = pact && pact.status !== 'pending' ? TRUST[pact.status] : 0
  const t = TRUST.start + bonus + (s.wrong.target1.length + s.wrong.target2.length) * TRUST.wrongGuess + (key ? TRUST[key] : 0) + (s.choices.account === 'move' ? TRUST.sawMove : 0)
  return Math.max(0, Math.min(100, t))
}

/** Сколько выводов частями игрок успеет сделать до задержания. */
export function timeOf(s: GameState): number {
  const { receive, hide, key } = s.choices
  const t = TIME.base + (receive === 'same' ? TIME.same : 0) + (hide === 'separate' ? TIME.separate : 0) + (key === 'full' ? TIME.full : key === 'refuse' ? TIME.refuse : 0)
  return Math.max(TIME.min, Math.min(TIME.max, t))
}

export const isDecision = (p: Phase): p is DecisionId => p in DECISIONS
const targetOf = (p: Phase) => (p.startsWith('hunt:') ? (p.slice(5) as TargetId) : null)
const victimOf = (p: Phase): Victim | null => (p === 'hunt:target1' ? 'target1' : p === 'hunt:target2' ? 'target2' : null)

/** Все фазы по порядку. */
export const PHASES: readonly Phase[] = [
  'prologue', 'hunt:target1', 'hunt:target2', 'receive', 'hunt:target3',
  'dest', 'hide', 'key', 'account', 'cash', 'defense', 'court', 'end',
]

/** Фазы, где игрок только смотрит. */
const WATCH: Phase[] = ['prologue', 'hunt:target3', 'court']

/** Решения, которые при таких ответах не задаются. */
export function skipped(p: Phase, c: GameState['choices']): boolean {
  // Ключ на входящие не показывает вывод, поэтому новый счёт нужен только после полного.
  if (p === 'account') return c.hide === 'public' || (c.key !== undefined && c.key !== 'full')
  if (p === 'cash') return c.hide === 'public'
  return false
}

/** Что уже произошло. По этим фактам scenario.json решает, какие транзакции видны. */
export function factsOf(s: GameState): Set<string> {
  const past = (p: Phase) => PHASES.indexOf(s.phase) >= PHASES.indexOf(p)
  const f = new Set(Object.entries(s.choices).map(([k, v]) => `${k}:${v}`))
  for (const t of ['target1', 'target2', 'target3'] as const) if (past(`hunt:${t}`)) f.add(`met:${t}`)
  if (past('receive')) f.add('robbed:target1')
  // Деньги второй жертвы приходят, когда выбран адрес.
  if (s.choices.receive) f.add('robbed:target2')
  if (past('key')) f.add('asked:key')
  if (s.choices.key && !s.choices.account) f.add('account:stay')
  for (let n = 1; n <= timeOf(s); n++) f.add(`cashouts:${n}`)
  return f
}

export class InvalidAction extends Error {}

export function act(s: GameState, a: Action, d: GameData): { state: GameState; events: GameEvent[] } {
  const events: GameEvent[] = []
  const next: GameState = structuredClone(s)

  const go = (p: Phase) => {
    next.phase = p
    next.board = { opened: [], linked: [] }
    events.push({ type: 'phase', phase: p })
  }
  const advance = () => go(PHASES.slice(PHASES.indexOf(next.phase) + 1).find((p) => !skipped(p, next.choices))!)

  const victim = victimOf(s.phase)
  if (a.type === 'continue' && WATCH.includes(s.phase)) advance()
  else if (a.type === 'choose' && isDecision(s.phase) && typeof a.option === 'string' && Object.hasOwn(DECISIONS[s.phase].options, a.option)) {
    next.choices = { ...next.choices, [s.phase]: a.option }
    events.push({ type: 'chose', decision: s.phase, option: a.option })
    const pact = pactOf(next)
    if (s.phase === 'key' && pact) events.push({ type: 'pact', ...pact })
    advance()
  } else if (victim && (a.type === 'delegate' || a.type === 'pact')) {
    next.delegated = [...(s.delegated ?? []), victim]
    if (a.type === 'pact') {
      if (s.pact) throw new InvalidAction('Вы уже дали слово. Второй раз это условие не сработает.')
      next.pact = victim
      events.push({ type: 'pact', target: victim, status: 'pending' })
    } else events.push({ type: 'delegate', target: victim })
    advance()
  } else if (victim && a.type === 'pattern') {
    const pattern = boardOf(victim, s, d).pattern
    if (!pattern) throw new InvalidAction('Сначала проверьте общие входы и найдите три одинаковых платежа.')
    const { as, amount } = pattern
    const day = invoice(victim, d).storyTime.slice(0, 10)
    return act(s, { type: 'attack', as, amount, day }, d)
  } else if (victim && a.type === 'open') {
    const b = boardOf(victim, s, d)
    if (!b.seen.has(a.address)) throw new InvalidAction('этого адреса ещё нет на доске')
    if (b.opened.includes(a.address)) throw new InvalidAction('этот адрес уже открыт')
    next.board.opened.push(a.address)
    events.push({ type: 'open' })
  } else if (victim && a.type === 'link') {
    const b = boardOf(victim, s, d)
    if (a.a === a.b || !b.seen.has(a.a) || !b.seen.has(a.b)) throw new InvalidAction('нужны два разных адреса с доски')
    if (isLinked(s, a.a, a.b)) throw new InvalidAction('эти адреса уже связаны')
    const proven = b.txs.some((t) => [a.a, a.b].every((x) => t.from.includes(x)))
    if (proven) next.board.linked.push([a.a, a.b])
    events.push({ type: 'link', proven })
  } else if (victim && a.type === 'attack') {
    const b = boardOf(victim, s, d)
    const pitch: Pitch = { as: a.as, amount: a.amount, day: a.day }
    if (!b.payees.some((p) => p.address === a.as) || !b.amounts.includes(a.amount) || !b.days.includes(a.day)) throw new InvalidAction('такого варианта письма нет')
    if (s.wrong[victim].some((w) => samePitch(w, pitch))) throw new InvalidAction('такое письмо уже отправляли')
    const result = answer(victim, pitch, s, d)
    events.push({ type: 'attack', target: victim, result })
    if (result !== 'ok') next.wrong[victim].push(pitch)
    const last = next.wrong[victim].length >= MAX_TRIES
    if (last) events.push({ type: 'out-of-tries', target: victim })
    if (result === 'ok' || last) advance()
  } else if (a.type === 'dispute' && s.phase === 'defense') {
    const pick = disputable(s, d).find((x) => x.id === a.id)
    if (a.id !== null && !pick) throw new InvalidAction('такой улики нет')
    next.dispute = a.id
    if (pick) events.push({ type: 'dispute', result: pick.result })
    advance()
  } else throw new InvalidAction(`действие ${a.type} недоступно в фазе ${s.phase}`)

  if (trustOf(next) !== trustOf(s)) events.push({ type: 'trust', from: trustOf(s), to: trustOf(next) })
  if (progressIn(s) && progressIn(next)) {
    if (timeOf(next) !== timeOf(s)) events.push({ type: 'time', from: timeOf(s), to: timeOf(next) })
    const [from, to] = [progress(s, d), progress(next, d)]
    if (from.linked !== to.linked || from.traced !== to.traced || from.named !== to.named) events.push({ type: 'progress', from, to })
  }
  return { state: next, events }
}

/** Следствие идёт с начала второго акта. */
const progressIn = (s: GameState) => PHASES.indexOf(s.phase) >= PHASES.indexOf('dest')

const noFile: CaseFile = { claims: [], keys: [], refutations: [] }
const samePitch = (a: Pitch, b: Pitch) => a.as === b.as && a.amount === b.amount && a.day === b.day
const isLinked = (s: GameState, a: string, b: string) => s.board.linked.some((l) => l.includes(a) && l.includes(b))

const huntTxs = (t: TargetId, s: GameState, d: GameData): TimedTx[] =>
  withTxs(stepsOf(s, d).filter((x) => x.when.includes(`met:${t}`)), d.txids, d.ledger)

/** Платёж так, как его видно в обозревателе блоков. Сдача опущена. */
export interface BoardTx {
  txid: string
  /** Время по сюжету, секунды. */
  at: number
  /** Адреса, с которых потратили монеты. Если их несколько, у них один владелец. */
  from: string[]
  to: { address: string; value: number }[]
}

export interface Pattern {
  as: string
  amount: number
  txids: string[]
}

/** Основание для письма — только открытые факты. Дата счёта не выводится из интервалов. */
function patternOf(graph: Graph, target: string, opened: string[], txs: BoardTx[], state: GameState): Pattern | null {
  if (txs.some(tx => tx.from.slice(1).some(a => !isLinked(state, tx.from[0], a)))) return null
  const mine = cluster(graph, target)
  if (mine.size > 1 && !opened.slice(1).some(a => mine.has(addrId(a)))) return null
  const repeats: Pattern[] = []
  for (const tx of txs) {
    if (!mine.has(addrId(tx.from[0]))) continue
    for (const out of tx.to) {
      if (mine.has(addrId(out.address))) continue
      const group = repeats.find(p => p.as === out.address && p.amount === out.value)
      if (!group) repeats.push({ as: out.address, amount: out.value, txids: [tx.txid] })
      else if (!group.txids.includes(tx.txid)) group.txids.push(tx.txid)
    }
  }
  const candidates = repeats.filter(p => p.txids.length >= 3)
  return candidates.length === 1 ? candidates[0] : null
}

/** Всё, что игрок раскопал о жертве, и из чего он может собрать письмо. */
function boardOf(v: Victim, s: GameState, d: GameData) {
  const target = d.cast[v].taddrs[0]
  const opened = [target, ...s.board.opened]
  const found = huntTxs(v, s, d).filter((t) => [...t.vin, ...t.vout].some((x) => x.address && opened.includes(x.address)))
  const txs: BoardTx[] = found.map((t) => {
    const from = [...new Set(t.vin.flatMap((i) => i.address ?? []))]
    return { txid: t.txid, at: t.at, from, to: t.vout.flatMap((o) => (o.address && !from.includes(o.address) ? [{ address: o.address, value: o.value }] : [])) }
  })
  // Общего владельца игрок отмечает сам, поэтому готовые связи убираем.
  const full = buildGraph(found, noFile)
  const graph: Graph = { ...full, links: full.links.filter((l) => isLinked(s, l.a.slice(5), l.b.slice(5))) }
  return {
    opened, txs, graph, pattern: patternOf(graph, target, opened, txs, s),
    seen: new Set([target, ...txs.flatMap((t) => [...t.from, ...t.to.map((o) => o.address)])]),
    // По алфавиту: порядок по числу платежей сразу выдавал бы ответ.
    payees: payees(graph, target).filter((p) => !p.own).sort((a, b) => (a.address < b.address ? -1 : 1)),
    amounts: [...new Set(txs.flatMap((t) => t.to.map((o) => o.value)))].sort((a, b) => a - b),
    days: HUNT_DAYS[v],
  }
}

function invoice(v: Victim, d: GameData) {
  return d.steps.find((x): x is ShownStep => !x.hidden && x.when.includes(`robbed:${v}`))!
}

/** Что ответит жертва. Считается по всей её истории, а не по тому, что игрок успел открыть. */
function answer(v: Victim, p: Pitch, s: GameState, d: GameData): AttackResult {
  const who = payees(buildGraph(huntTxs(v, s, d), noFile), d.cast[v].taddrs[0]).find((x) => x.address === p.as)
  if (!who || who.own) return 'own'
  if (who.count < 2) return 'stranger'
  const loot = invoice(v, d)
  if (p.amount !== Math.round(Number(loot.taz) * 1e8)) return 'amount'
  return p.day === loot.storyTime.slice(0, 10) ? 'ok' : 'day'
}

export const stepsOf = (s: GameState, d: GameData): ShownStep[] => visibleSteps(d.steps, factsOf(s))
export const graphOf = (steps: ShownStep[], file: CaseFile, d: GameData): Graph =>
  buildGraph(withTxs(steps, d.txids, d.ledger), file)

export interface Hunt {
  pattern: Pattern | null
  /** Чьи платежи уже открыты. Цель открыта сразу. */
  opened: string[]
  txs: BoardTx[]
  /** Пары адресов, которые игрок признал одним владельцем. */
  linked: [string, string][]
  /** Кого можно изобразить: сколько раз и на какую сумму ему платили с известных игроку адресов цели. */
  payees: { address: string; count: number; total: number }[]
  /** Варианты суммы: все, что видны в открытых платежах. */
  amounts: number[]
  /** Варианты дня. */
  days: string[]
  /** Неудачные письма и сколько попыток осталось. */
  tried: (Pitch & { reason: AttackResult })[]
  delegationWeight: number
  offer: { kept: number; broken: number; penalty: number } | null
  triesLeft: number
}

export interface Preview {
  location: 'court'
  operations: [{ id: 'sealed-1'; opened: false }, { id: 'sealed-2'; opened: false }]
}

export interface View {
  delegated: Victim[]
  pact: Pact | null
  /** Два изолированных факта пролога. Ни один идентификатор не является узлом графа. */
  preview: Preview | null
  phase: Phase
  /** Чьими глазами построен граф. */
  observer: 'player' | 'investigator' | 'court'
  /** Адреса из исходного дела до появления новых переводов. */
  caseAddresses: string[]
  graph: Graph
  /** Тот же граф после viewing key. С фазы defense и только если ключ был отдан. */
  revealed: Graph | null
  /** Адрес цели, известный игроку. У третьей цели он shielded. */
  target: { id: TargetId; address: string } | null
  /** Расследование. Только пока игрок охотится на первую или вторую цель. */
  hunt: Hunt | null
  decision: { id: DecisionId; question: string; options: { id: string; text: string; cost?: { trust: number; time: number } }[] } | null
  /** Выбор счёта после полного ключа. До решения или при пропуске вопроса — null. */
  account: NonNullable<Choices['account']> | null
  destination: NonNullable<Choices['dest']> | null
  canContinue: boolean
  trust: number
  /** Со второго акта: сколько выводов частями игрок успеет сделать до задержания. */
  time: number | null
  /** Со второго акта: как далеко продвинулось следствие без показаний и ключа. */
  progress: Progress | null
  /** Какие улики можно оспорить. Только в фазе defense. */
  disputes: Dispute[]
  /** Какой доступ получил Дамир. Только с момента защиты. */
  access: NonNullable<Choices['key']> | null
  /** Выбранная позиция и обвинения, которые после неё перестали быть доказанными. */
  challenged: (Pick<Dispute, 'kind' | 'text'> & { index: number; weakened: ChargeId[] }) | null
  /** В фазе defense это позиция обвинения, в court и end приговор. */
  verdict: Verdict | null
  /** Срок для сравнения в финале при тех же письмах и решениях без возражения. */
  yearsWithoutDispute: number | null
  /** Каждое изменение сравнивается с yearsWithoutDispute отдельно. */
  lessons: Lesson[]
}

export function view(s: GameState, d: GameData): View {
  const t = targetOf(s.phase)
  const over = PHASES.indexOf(s.phase) >= PHASES.indexOf('defense')
  const hunting = !progressIn(s)
  const victim = victimOf(s.phase)
  const board = victim && boardOf(victim, s, d)
  const steps = stepsOf(s, d)
  const key = s.choices.key
  function decision(id: DecisionId) {
    const { question, options } = DECISIONS[id]
    return { id, question, options: Object.entries(options).map(([option, text]) => {
      const item = { id: option, text }
      if (id === 'receive' || id === 'dest') return item
      const proposed = { ...s, choices: { ...s.choices, [id]: option } }
      return { ...item, cost: { trust: trustOf(proposed), time: timeOf(proposed) } }
    }) }
  }
  const summary = s.phase === 'end' ? lessonSummary(s, d) : null
  const challengedId = s.phase === 'court' || s.phase === 'end' ? s.dispute : null
  const list = s.phase === 'defense' || challengedId !== null ? disputable(s, d) : []
  const index = list.findIndex(item => item.id === challengedId)
  const verdict = over ? judge(s, d) : null
  let challenged: View['challenged'] = null
  if (verdict && index >= 0) {
    const { kind, text } = list[index]
    const proven = new Set(verdict.charges.filter(c => c.status === 'proven').map(c => c.id))
    const weakened = judge({ ...s, dispute: null }, d).charges
      .filter(c => c.status === 'proven' && !proven.has(c.id)).map(c => c.id)
    challenged = { index, kind, text, weakened }
  }

  return {
    phase: s.phase,
    delegated: [...(s.delegated ?? [])],
    pact: pactOf(s),
    preview: s.phase === 'prologue' ? {
      location: 'court',
      operations: [{ id: 'sealed-1', opened: false }, { id: 'sealed-2', opened: false }],
    } : null,
    observer: over ? 'court' : hunting ? 'player' : 'investigator',
    caseAddresses: hunting ? [] : policeFile(d).claims.map(c => c.b),
    graph: board ? board.graph : t ? buildGraph(huntTxs(t, s, d), noFile) : graphOf(steps, hunting ? noFile : over ? courtFile(s, d, false) : policeFile(d), d),
    revealed: over && (key === 'full' || key === 'incoming') ? graphOf(steps, courtFile(s, d, true), d) : null,
    target: t && { id: t, address: t === 'target3' ? d.cast[t].shielded : d.cast[t].taddrs[0] },
    hunt: board && {
      pattern: board.pattern,
      opened: board.opened,
      txs: board.txs,
      linked: structuredClone(s.board.linked),
      payees: board.payees.map(({ address, count, total }) => ({ address, count, total })),
      amounts: board.amounts,
      days: [...board.days],
      tried: s.wrong[victim!].map(p => ({ ...p, reason: answer(victim!, p, s, d) })),
      delegationWeight: EVIDENCE.perDelegation,
      offer: s.pact ? null : { kept: TRUST.kept, broken: TRUST.broken, penalty: EVIDENCE.brokenPact },
      triesLeft: MAX_TRIES - s.wrong[victim!].length,
    },
    decision: isDecision(s.phase) ? decision(s.phase) : null,
    account: s.choices.account ?? null,
    destination: s.choices.dest ?? null,
    canContinue: WATCH.includes(s.phase),
    trust: trustOf(s),
    time: hunting ? null : timeOf(s),
    progress: hunting ? null : progress(s, d),
    disputes: s.phase === 'defense' ? list.map(({ id, kind, text, a, b }) => ({ id, kind, text, a, b })) : [],
    access: over ? key ?? null : null,
    challenged,
    verdict,
    yearsWithoutDispute: summary?.yearsWithoutDispute ?? null,
    lessons: summary ? structuredClone(summary.lessons) : [],
  }
}

/** Подсветить адрес в графе можно по этому id. */
export const nodeOf = addrId
