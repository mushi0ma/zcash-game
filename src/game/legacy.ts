import { DECISIONS, MAX_TRIES } from './content.ts'
import { act, InvalidAction, isDecision, newGame, PHASES, view, type Action, type GameData, type GameState, type Hunt, type Pitch, type Victim } from './engine.ts'

const MAX_SNAPSHOT_LENGTH = 65_536
const MAX_BOARD_MOVES = 128
const decisions = PHASES.filter(isDecision)

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function hasFields<K extends string>(value: unknown, fields: readonly K[]): value is Record<K, unknown> {
  return isRecord(value) && Object.keys(value).length === fields.length && fields.every((key) => Object.hasOwn(value, key))
}

function isToken(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 128
}

function isPair(value: unknown): value is [string, string] {
  return Array.isArray(value) && value.length === 2 && value.every(isToken)
}

function isPitch(value: unknown): value is Pitch {
  return hasFields(value, ['as', 'amount', 'day']) && isToken(value.as) && isToken(value.day) &&
    typeof value.amount === 'number' && Number.isSafeInteger(value.amount) && value.amount >= 0 && !Object.is(value.amount, -0)
}

function readAttempts(value: unknown): Pitch[] | null {
  if (!Array.isArray(value) || value.length > MAX_TRIES || !value.every(isPitch)) return null
  return value.map(({ as, amount, day }) => ({ as, amount, day }))
}

function readLegacy(text: string): GameState | null {
  if (typeof text !== 'string' || text.length > MAX_SNAPSHOT_LENGTH) return null
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (error) {
    if (error instanceof SyntaxError) return null
    throw error
  }
  if (!hasFields(raw, ['phase', 'choices', 'board', 'wrong', 'dispute'])) return null
  const phase = PHASES.find((p) => p === raw.phase)
  if (!phase || !(raw.dispute === null || typeof raw.dispute === 'string') || !isRecord(raw.choices)) return null
  if (!hasFields(raw.board, ['opened', 'linked']) || !hasFields(raw.wrong, ['target1', 'target2'])) return null
  const { opened, linked } = raw.board
  if (!Array.isArray(opened) || !Array.isArray(linked) || opened.length + linked.length > MAX_BOARD_MOVES ||
    !opened.every(isToken) || !linked.every(isPair)) return null
  const target1 = readAttempts(raw.wrong.target1)
  const target2 = readAttempts(raw.wrong.target2)
  if (!target1 || !target2) return null

  let choices: GameState['choices'] = {}
  for (const [key, value] of Object.entries(raw.choices)) {
    const id = decisions.find((d) => d === key)
    if (!id || !isToken(value) || !Object.hasOwn(DECISIONS[id].options, value)) return null
    choices = { ...choices, [id]: value }
  }
  return { phase, choices, wrong: { target1, target2 }, board: { opened, linked }, dispute: raw.dispute }
}

function apply(state: GameState, action: Action, data: GameData): GameState | null {
  try {
    return act(state, action, data).state
  } catch (error) {
    if (error instanceof InvalidAction) return null
    throw error
  }
}

function* boardMoves(hunt: Hunt, saved: GameState['board'] | null, state: GameState): Generator<Action> {
  if (saved) {
    const address = saved.opened[state.board.opened.length]
    const pair = saved.linked[state.board.linked.length]
    if (address !== undefined) yield { type: 'open', address }
    if (pair) yield { type: 'link', a: pair[0], b: pair[1] }
    return
  }
  const addresses = new Set(hunt.txs.flatMap((t) => [...t.from, ...t.to.map((o) => o.address)]))
  for (const address of hunt.opened) addresses.delete(address)
  for (const address of addresses) yield { type: 'open', address }
  for (const { from } of hunt.txs) {
    for (const [i, a] of from.entries()) {
      for (const b of from.slice(i + 1)) yield { type: 'link', a, b }
    }
  }
}

type Path = { state: GameState; actions: Action[] }

function restoreHunt(state: GameState, victim: Victim, desired: GameState, data: GameData): Path | null {
  const saved = state.phase === desired.phase ? desired.board : null
  const attempts = desired.wrong[victim]
  const queue: Path[] = [{ state, actions: [] }]
  const seen = new Set<string>()
  for (const { state: at, actions } of queue) {
    const n = at.wrong[victim].length
    if (at.phase !== state.phase) {
      if (!saved && n === attempts.length) return { state: at, actions }
      continue
    }
    const { opened, linked } = at.board
    if (saved && n === attempts.length && opened.length === saved.opened.length && linked.length === saved.linked.length) {
      return { state: at, actions }
    }

    // На старой доске порядок неизвестен. На текущей каждый массив известен целиком.
    const key = saved
      ? `${n}/${opened.length}/${linked.length}`
      : JSON.stringify([n, opened.toSorted(), linked.map((pair) => JSON.stringify(pair.toSorted())).sort()])
    if (seen.has(key)) continue
    seen.add(key)
    const hunt = view(at, data).hunt
    if (!hunt) return null

    const wrong = attempts[n]
    if (wrong) {
      const action: Action = { type: 'attack', ...wrong }
      const next = apply(at, action, data)
      if (next?.wrong[victim].length === n + 1) queue.push({ state: next, actions: [...actions, action] })
    } else if (!saved) {
      for (const { address: as } of hunt.payees) {
        for (const amount of hunt.amounts) {
          for (const day of hunt.days) {
            const action: Action = { type: 'attack', as, amount, day }
            const next = apply(at, action, data)
            if (next && next.phase !== state.phase && next.wrong[victim].length === n) {
              return { state: next, actions: [...actions, action] }
            }
          }
        }
      }
    }
    for (const action of boardMoves(hunt, saved, at)) {
      const next = apply(at, action, data)
      if (next && (action.type !== 'link' || next.board.linked.length > linked.length)) {
        queue.push({ state: next, actions: [...actions, action] })
      }
    }
  }
  return null
}

function matches(state: GameState, expected: GameState): boolean {
  return state.phase === expected.phase && state.dispute === expected.dispute &&
    decisions.every((key) => state.choices[key] === expected.choices[key]) &&
    JSON.stringify(state.board) === JSON.stringify(expected.board) && JSON.stringify(state.wrong) === JSON.stringify(expected.wrong)
}

/** Восстановить достижимый журнал из снимка старого клиента. */
export function legacyActions(text: string, data: GameData): Action[] | null {
  const saved = readLegacy(text)
  if (!saved) return null
  let state = newGame()
  const actions: Action[] = []
  const target = PHASES.indexOf(saved.phase)
  while (PHASES.indexOf(state.phase) <= target) {
    const current = state.phase === saved.phase
    const victim = state.phase === 'hunt:target1' ? 'target1' : state.phase === 'hunt:target2' ? 'target2' : null
    if (victim) {
      const path = restoreHunt(state, victim, saved, data)
      if (!path) return null
      state = path.state
      actions.push(...path.actions)
      if (!current) continue
    }
    if (current) return matches(state, saved) ? actions : null

    let action: Action = { type: 'continue' }
    if (state.phase === 'defense') action = { type: 'dispute', id: saved.dispute }
    if (isDecision(state.phase)) {
      const option = saved.choices[state.phase]
      if (option === undefined) return null
      action = { type: 'choose', option }
    }
    const next = apply(state, action, data)
    if (!next) return null
    actions.push(action)
    state = next
  }
  return null
}
