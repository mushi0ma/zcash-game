// Движок игры без интерфейса. Состояние меняется только через act(), всё остальное вычисляется.
//
//   let s = newGame()
//   const v = view(s, data)            что показать
//   const { state, events } = act(s, { type: 'choose', option: 'fresh' }, data)
//
// Состояние это обычный JSON: его можно сохранить и загрузить.

import { addrId, buildGraph, payees, type Payee } from '../core/graph.ts'
import { visibleSteps, withTxs, type ShownStep } from '../core/story.ts'
import type { CaseFile, Disclosure, Graph, PublicTx, Step } from '../core/types.ts'
import { DECISIONS, TRUST, type DecisionId, type TargetId } from './content.ts'
import { courtFile, disputable, judge, lessons, policeFile, progress, type Dispute, type Lesson, type Progress, type Verdict } from './court.ts'

export type KeyKind = 'full' | 'incoming'
export type Cast = Record<string, { taddrs: string[]; shielded: string }>

/** Данные testnet и расшифровка. Ключи трат сюда не попадают. */
export interface GameData {
  steps: Step[]
  txids: Record<string, string>
  ledger: PublicTx[]
  /** Адреса персонажей. Игроку их нельзя показывать раньше времени. */
  cast: Cast
  /** Настоящая расшифровка viewing key (src/reveal). */
  disclose: (key: KeyKind) => Disclosure
}

export type Phase = 'prologue' | `hunt:${TargetId}` | DecisionId | 'defense' | 'court' | 'end'

export interface GameState {
  phase: Phase
  choices: Partial<Record<DecisionId, string>>
  /** Неверные догадки по каждой цели: адреса, за которые уже пробовали себя выдать. */
  wrong: Record<'target1' | 'target2', string[]>
  /** Оспоренная улика. null: защита промолчала или до неё ещё не дошло. */
  dispute: string | null
}

export type Action =
  | { type: 'continue' }
  /** Притвориться владельцем этого адреса. */
  | { type: 'attack'; as: string }
  | { type: 'choose'; option: string }
  /** Оспорить улику из view.disputes. null: ничего не оспаривать. */
  | { type: 'dispute'; id: string | null }

export type GameEvent =
  /** own: это адрес самой жертвы. stranger: платили один раз, письму не поверят. */
  | { type: 'attack'; target: TargetId; result: 'ok' | 'own' | 'stranger' }
  | { type: 'chose'; decision: DecisionId; option: string }
  | { type: 'trust'; from: number; to: number }
  /** AQYL продвинулся или потерял след. */
  | { type: 'progress'; from: Progress; to: Progress }
  /** ok: улика ослабла. weak: почти не подействовало. caught: ключ показал, что это ложь. */
  | { type: 'dispute'; result: 'ok' | 'weak' | 'caught' }
  | { type: 'phase'; phase: Phase }

export const newGame = (): GameState => ({
  phase: 'prologue',
  choices: {},
  wrong: { target1: [], target2: [] },
  dispute: null,
})

/** Доверие Дамира, 0–100. Всегда следует из решений, отдельно не хранится. */
export function trustOf(s: GameState): number {
  const key = s.choices.key as KeyKind | 'refuse' | undefined
  const t = TRUST.start + (s.wrong.target1.length + s.wrong.target2.length) * TRUST.wrongGuess + (key ? TRUST[key] : 0) + (s.choices.account === 'move' ? TRUST.sawMove : 0)
  return Math.max(0, Math.min(100, t))
}

export const isDecision = (p: Phase): p is DecisionId => p in DECISIONS
const targetOf = (p: Phase) => (p.startsWith('hunt:') ? (p.slice(5) as TargetId) : null)

const ORDER: Phase[] = [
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
  const past = (p: Phase) => ORDER.indexOf(s.phase) >= ORDER.indexOf(p)
  const f = new Set(Object.entries(s.choices).map(([k, v]) => `${k}:${v}`))
  for (const t of ['target1', 'target2', 'target3'] as const) if (past(`hunt:${t}`)) f.add(`met:${t}`)
  if (past('receive')) f.add('robbed:target1')
  // Деньги второй жертвы приходят, когда выбран адрес.
  if (s.choices.receive) f.add('robbed:target2')
  if (past('key')) f.add('asked:key')
  if (s.choices.key && !s.choices.account) f.add('account:stay')
  return f
}

export function act(s: GameState, a: Action, d: GameData): { state: GameState; events: GameEvent[] } {
  const events: GameEvent[] = []
  const next: GameState = structuredClone(s)

  const go = (p: Phase) => {
    next.phase = p
    events.push({ type: 'phase', phase: p })
  }
  const advance = () => go(ORDER.slice(ORDER.indexOf(next.phase) + 1).find((p) => !skipped(p, next.choices))!)

  const target = targetOf(s.phase)
  if (a.type === 'continue' && WATCH.includes(s.phase)) advance()
  else if (a.type === 'choose' && isDecision(s.phase) && Object.hasOwn(DECISIONS[s.phase].options, a.option)) {
    next.choices[s.phase] = a.option
    events.push({ type: 'chose', decision: s.phase, option: a.option })
    advance()
  } else if (a.type === 'attack' && (target === 'target1' || target === 'target2')) {
    const pick = huntOptions(s, d).find((p) => p.address === a.as)
    if (!pick) throw new Error('жертва не платила на этот адрес')
    if (s.wrong[target].includes(a.as)) throw new Error('за него уже пробовали себя выдать')
    const result = pick.own ? 'own' : pick.count < 2 ? 'stranger' : 'ok'
    events.push({ type: 'attack', target, result })
    if (result === 'ok') advance()
    else next.wrong[target].push(a.as)
  } else if (a.type === 'dispute' && s.phase === 'defense') {
    const pick = disputable(s, d).find((x) => x.id === a.id)
    if (a.id !== null && !pick) throw new Error('такой улики нет')
    next.dispute = a.id
    if (pick) events.push({ type: 'dispute', result: pick.result })
    advance()
  } else throw new Error(`действие ${a.type} недоступно в фазе ${s.phase}`)

  if (trustOf(next) !== trustOf(s)) events.push({ type: 'trust', from: trustOf(s), to: trustOf(next) })
  if (progressIn(s) && progressIn(next)) {
    const [from, to] = [progress(s, d), progress(next, d)]
    if (from.linked !== to.linked || from.traced !== to.traced || from.named !== to.named) events.push({ type: 'progress', from, to })
  }
  return { state: next, events }
}

/** Следствие идёт с начала второго акта. */
const progressIn = (s: GameState) => ORDER.indexOf(s.phase) >= ORDER.indexOf('dest')

/**
 * Прочитать сохранение. null, если оно испорчено или сделано в другой версии игры:
 * тогда начинаем заново, а не падаем посреди сцены.
 */
export function restore(text: string): GameState | null {
  try {
    const s = JSON.parse(text) as GameState
    const now = ORDER.indexOf(s.phase)
    if (now < 0 || !(s.dispute === null || typeof s.dispute === 'string')) return null
    if (![s.wrong.target1, s.wrong.target2].every((w) => Array.isArray(w) && w.every((x) => typeof x === 'string'))) return null
    const choices: GameState['choices'] = {}
    for (const p of ORDER.slice(0, now).filter(isDecision)) {
      if (skipped(p, choices)) continue
      const o = s.choices[p]
      if (o === undefined || !Object.hasOwn(DECISIONS[p].options, o)) return null
      choices[p] = o
    }
    if (skipped(s.phase, choices) || Object.keys(s.choices).length !== Object.keys(choices).length) return null
    return { phase: s.phase, choices, wrong: { target1: s.wrong.target1, target2: s.wrong.target2 }, dispute: s.dispute }
  } catch {
    return null
  }
}

/** За кого можно себя выдать. У shielded-цели список пуст: публичных платежей нет. */
function huntOptions(s: GameState, d: GameData): Payee[] {
  const t = targetOf(s.phase)
  // По алфавиту: порядок по числу платежей сразу выдавал бы ответ.
  return t ? payees(huntGraph(t, s, d), d.cast[t].taddrs[0]).sort((a, b) => (a.address < b.address ? -1 : 1)) : []
}

const noFile: CaseFile = { claims: [], keys: [], refutations: [] }

function huntGraph(t: TargetId, s: GameState, d: GameData): Graph {
  return graphOf(stepsOf(s, d).filter((x) => x.when.includes(`met:${t}`)), noFile, d)
}

export const stepsOf = (s: GameState, d: GameData): ShownStep[] => visibleSteps(d.steps, factsOf(s))
export const graphOf = (steps: ShownStep[], file: CaseFile, d: GameData): Graph =>
  buildGraph(withTxs(steps, d.txids, d.ledger), file)

export interface View {
  phase: Phase
  /** Чьими глазами построен граф. */
  observer: 'player' | 'aqyl' | 'court'
  graph: Graph
  /** Тот же граф после viewing key. С фазы defense и только если ключ был отдан. */
  revealed: Graph | null
  /** Адрес цели, известный игроку. У третьей цели он shielded. */
  target: { id: TargetId; address: string } | null
  /** Кого можно изобразить: сколько раз и на какую сумму ему платили. */
  attack: { address: string; count: number; total: number; tried: boolean }[]
  decision: { id: DecisionId; question: string; options: { id: string; text: string }[] } | null
  canContinue: boolean
  trust: number
  /** Со второго акта: как далеко продвинулся AQYL без показаний и ключа. */
  progress: Progress | null
  /** Какие улики можно оспорить. Только в фазе defense. */
  disputes: Dispute[]
  /** В фазе defense это позиция обвинения, в court и end приговор. */
  verdict: Verdict | null
  /** В конце: какие решения игрока его подвели. */
  lessons: Lesson[]
}

export function view(s: GameState, d: GameData): View {
  const t = targetOf(s.phase)
  const over = ORDER.indexOf(s.phase) >= ORDER.indexOf('defense')
  const hunting = !progressIn(s)
  const tried = t && t !== 'target3' ? s.wrong[t] : []
  const steps = stepsOf(s, d)
  const key = s.choices.key

  return {
    phase: s.phase,
    observer: over ? 'court' : hunting ? 'player' : 'aqyl',
    graph: t ? huntGraph(t, s, d) : graphOf(steps, hunting ? noFile : over ? courtFile(s, d, false) : policeFile(d), d),
    revealed: over && (key === 'full' || key === 'incoming') ? graphOf(steps, courtFile(s, d, true), d) : null,
    target: t && { id: t, address: t === 'target3' ? d.cast[t].shielded : d.cast[t].taddrs[0] },
    attack: huntOptions(s, d).map(({ address, count, total }) => ({ address, count, total, tried: tried.includes(address) })),
    decision: isDecision(s.phase)
      ? {
          id: s.phase,
          question: DECISIONS[s.phase].question,
          options: Object.entries(DECISIONS[s.phase].options).map(([id, text]) => ({ id, text })),
        }
      : null,
    canContinue: WATCH.includes(s.phase),
    trust: trustOf(s),
    progress: hunting ? null : progress(s, d),
    disputes: s.phase === 'defense' ? disputable(s, d).map(({ id, text, a, b }) => ({ id, text, a, b })) : [],
    verdict: over ? judge(s, d) : null,
    lessons: s.phase === 'end' ? lessons(s, d) : [],
  }
}

/** Подсветить адрес в графе можно по этому id. */
export const nodeOf = addrId
