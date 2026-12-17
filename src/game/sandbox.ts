import type { Action, GameData, GameEvent, View } from './engine.ts'
import { sceneActions } from './scenes.ts'
import { Session, type Accepted, type Frame } from './session.ts'

export { DECISIONS, CHARGES, PROVEN, SUSPECTED, DISPUTE, type Choices } from './content.ts'
export { complete } from './court.ts'
export { PHASES, type Action, type GameData, type GameEvent, type Phase, type View } from './engine.ts'
export type { Frame } from './session.ts'

export type Entry = { view: View; events: GameEvent[]; action: Action['type'] | null }
type RecordedEntry = Entry & { checkpoint: string }

function initial(session: Session): RecordedEntry {
  return { view: session.current().view, events: [], action: null, checkpoint: session.export() }
}

function record(action: Action, result: Accepted, checkpoint: string): RecordedEntry {
  const { view, events } = result
  return { ...structuredClone({ view, events }), action: action.type, checkpoint }
}

function play(session: Session, action: Action): Accepted {
  const result = session.dispatch(action, session.current().revision)
  if (!result.accepted) throw new Error('Действие недоступно в этой сцене')
  return result
}

function restoreCheckpoint(session: Session, checkpoint: string): void {
  if (!session.restore(checkpoint).accepted) throw new Error('Не удалось открыть сохранённую позицию')
}

/** Отдельная сессия с перемещением между принятыми ходами. */
export class Sandbox {
  readonly #data: GameData
  readonly #session: Session
  #entries: RecordedEntry[]
  #index = 0

  constructor(data: GameData) {
    this.#data = data
    this.#session = new Session(data)
    this.#entries = [initial(this.#session)]
  }

  current(): Frame {
    return this.#session.current()
  }

  get entries(): readonly Entry[] {
    return structuredClone(this.#entries.map(({ action, view, events }) => ({ action, view, events })))
  }

  get index(): number {
    return this.#index
  }

  dispatch(action: Action, revision: number): ReturnType<Session['dispatch']> {
    const result = this.#session.dispatch(action, revision)
    if (result.accepted) {
      this.#entries.splice(this.#index + 1, this.#entries.length, record(action, result, this.export()))
      this.#index++
    }
    return result
  }

  seek(index: number): void {
    const entry = this.#entries[index]
    if (!Number.isSafeInteger(index) || !entry) throw new RangeError('Такой позиции в истории нет')
    restoreCheckpoint(this.#session, entry.checkpoint)
    this.#index = index
  }

  scene(params: URLSearchParams): void {
    const candidate = new Session(this.#data)
    const entries = [initial(candidate)]
    for (const action of sceneActions(params, this.#data) ?? []) {
      const result = play(candidate, action)
      entries.push(record(action, result, candidate.export()))
    }
    this.#replace(entries, candidate.export())
  }

  export(): string {
    return this.#session.export()
  }

  restore(text: string): 'ok' | 'version' | 'dataset' | 'invalid-save' {
    const candidate = new Session(this.#data)
    const first = initial(candidate)
    const restored = candidate.restore(text)
    if (!restored.accepted) {
      return restored.reason === 'version' || restored.reason === 'dataset' ? restored.reason : 'invalid-save'
    }
    this.#replace([first, ...candidate.history()], candidate.export())
    return 'ok'
  }

  compare(id: string): { silent: View; challenged: View } {
    if (this.current().view.phase !== 'defense') throw new Error('Сравнение доступно в фазе защиты')
    const checkpoint = this.export()
    const branch = new Session(this.#data)
    restoreCheckpoint(branch, checkpoint)
    const silent = play(branch, { type: 'dispute', id: null }).view
    restoreCheckpoint(branch, checkpoint)
    const challenged = play(branch, { type: 'dispute', id }).view
    return { silent, challenged }
  }

  #replace(entries: RecordedEntry[], checkpoint: string): void {
    restoreCheckpoint(this.#session, checkpoint)
    this.#entries = entries
    this.#index = entries.length - 1
  }
}
