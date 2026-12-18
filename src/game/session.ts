import { MAX_TRIES } from './content.ts'
import { act, InvalidAction, newGame, PHASES, view, type Action, type GameData, type GameEvent, type View } from './engine.ts'

export type Frame = { readonly revision: number; readonly view: View }
export type Accepted = Frame & { accepted: true; events: GameEvent[] }
type Reason = 'stale' | 'invalid-action' | 'invalid-save' | 'version' | 'dataset'
type Rejected = { accepted: false; revision: number; reason: Reason; message?: string }
type Move = [Action['type'], ...number[]]
const VERSION = 2

/** Порядок адресов задают открытые операции, в том числе ещё не связанные входы. */
export function addresses(hunt: NonNullable<View['hunt']>) {
  return [...new Set([...hunt.opened, ...hunt.txs.flatMap(t => [...t.from, ...t.to.map(o => o.address)])])]
}

function encode(action: Action, v: View): Move {
  switch (action.type) {
    case 'pact': case 'delegate': case 'pattern': case 'continue': return [action.type]
    case 'open': return ['open', addresses(v.hunt!).indexOf(action.address)]
    case 'link': {
      const seen = addresses(v.hunt!)
      return ['link', seen.indexOf(action.a), seen.indexOf(action.b)]
    }
    case 'attack': {
      const { payees, amounts, days } = v.hunt!
      return ['attack', payees.findIndex(p => p.address === action.as), amounts.indexOf(action.amount), days.indexOf(action.day)]
    }
    case 'choose': return ['choose', v.decision!.options.findIndex(o => o.id === action.option)]
    case 'dispute': return ['dispute', action.id === null ? 0 : 1 + v.disputes.findIndex(d => d.id === action.id)]
  }
}

function decode(move: unknown, { hunt, decision, disputes }: View): Action | null {
  if (!Array.isArray(move) || move.length > 4 || !move.slice(1).every(i => Number.isSafeInteger(i) && i >= 0)) return null
  const [type, i, j, k] = move
  if (type === 'continue' && move.length === 1) return { type }
  if (type === 'choose' && move.length === 2 && decision?.options[i]) return { type, option: decision.options[i].id }
  if (type === 'dispute' && move.length === 2 && (i === 0 || disputes[i - 1])) return { type, id: i === 0 ? null : disputes[i - 1].id }
  if (!hunt) return null
  if ((type === 'pattern' || type === 'delegate' || type === 'pact') && move.length === 1) return { type }
  const seen = addresses(hunt)
  if (type === 'open' && move.length === 2 && seen[i]) return { type, address: seen[i] }
  if (type === 'link' && move.length === 3 && seen[i] && seen[j]) return { type, a: seen[i], b: seen[j] }
  if (type === 'attack' && move.length === 4 && hunt.payees[i] && hunt.amounts[j] !== undefined && hunt.days[k]) {
    return { type, as: hunt.payees[i].address, amount: hunt.amounts[j], day: hunt.days[k] }
  }
  return null
}

/** Один владелец состояния. Номер экрана не берётся из сохранения. */
export class Session {
  readonly #data: GameData
  #state = newGame()
  #revision = 0
  #moves: Move[] = []
  #view: View

  constructor(data: GameData) {
    this.#data = data
    this.#view = view(this.#state, data)
  }

  current(): Frame {
    return { revision: this.#revision, view: structuredClone(this.#view) }
  }

  #reject(reason: Reason): Rejected {
    return { accepted: false, reason, revision: this.#revision }
  }

  dispatch(action: Action, revision: number): (Accepted & { recorded: boolean }) | Rejected {
    if (revision !== this.#revision) return this.#reject('stale')
    let next
    try {
      next = act(this.#state, action, this.#data)
    } catch (error) {
      if (error instanceof InvalidAction) return { ...this.#reject('invalid-action'), message: error.message }
      throw error
    }
    const projected = view(next.state, this.#data)
    const recorded = !next.events.some(e => e.type === 'link' && !e.proven)
    if (recorded) this.#moves.push(encode(action, this.#view))
    this.#state = next.state
    this.#view = projected
    this.#revision++
    return { ...this.current(), accepted: true, recorded, events: next.events }
  }

  export(): string {
    return JSON.stringify({ version: VERSION, dataset: this.#data.dataset, actions: this.#moves })
  }

  #replay(move: unknown) {
    const action = decode(move, this.#view)
    if (!action) return null
    const result = this.dispatch(action, this.#revision)
    if (!result.accepted || !result.recorded) return null
    return { action: action.type, view: result.view, events: result.events }
  }

  /** Кадры сохранённого префикса без изменения текущей сессии. */
  *history() {
    const moves = this.#moves.slice()
    const replay = new Session(this.#data)
    for (const move of moves) {
      const entry = replay.#replay(move)
      if (!entry) throw new Error('Записанный ход больше недоступен')
      yield { ...entry, checkpoint: replay.export() }
    }
  }

  #replace(other: Session): Accepted {
    this.#state = other.#state
    this.#view = other.#view
    this.#moves = other.#moves
    this.#revision++
    return { ...this.current(), accepted: true, events: [] }
  }

  reset(): Accepted {
    return this.#replace(new Session(this.#data))
  }

  /** При отказе ни один промежуточный ход не публикуется. */
  restore(text: string): Accepted | Rejected {
    if (typeof text !== 'string' || text.length > 65536) return this.#reject('invalid-save')
    let save: unknown
    try {
      save = JSON.parse(text)
    } catch (error) {
      if (error instanceof SyntaxError) return this.#reject('invalid-save')
      throw error
    }
    if (!save || typeof save !== 'object' || Object.keys(save).length !== 3 ||
      !('version' in save && 'dataset' in save && 'actions' in save)) return this.#reject('invalid-save')
    if (save.version !== VERSION) return this.#reject('version')
    if (save.dataset !== this.#data.dataset) return this.#reject('dataset')
    // Каждую доску можно расширить на один ход на адрес и на пару общих входов.
    const n = new Set(this.#data.ledger.flatMap(t => [...t.vin, ...t.vout].map(x => x.address))).size
    const limit = PHASES.length + 2 * (MAX_TRIES + n + n * (n - 1) / 2)
    if (!Array.isArray(save.actions) || save.actions.length > limit) return this.#reject('invalid-save')
    const candidate = new Session(this.#data)
    for (const move of save.actions) {
      if (!candidate.#replay(move)) return this.#reject('invalid-save')
    }
    return this.#replace(candidate)
  }
}
