import { projectScene, type Action, type GameData, type SceneView } from '../game/engine.ts'
import { legacyActions } from '../game/legacy.ts'
import { Session, type Accepted } from '../game/session.ts'

const KEY = 'zcash-game-save-v2'
const PREVIOUS = 'zcash-game-save-v1'
type Store = Pick<Storage, 'getItem' | 'setItem'>
type Status = 'new' | 'restored' | 'migrated' | 'blocked' | 'unavailable' | 'saved'
export type ReplayFrom = 'key' | 'defense'
type Cash = 'now' | 'later' | null
export type ReplayInfo = { from: ReplayFrom } & (
  | { original: null; cash: null }
  | { original: SceneView; cash: { original: Cash; current: Cash } }
)

function cashChoice(session: Session): Cash {
  for (const { events } of session.history()) {
    for (const event of events) {
      if (event.type === 'chose' && event.decision === 'cash' &&
        (event.option === 'now' || event.option === 'later')) return event.option
    }
  }
  return null
}

/** В отладочной песочнице этот адаптер не подключается. */
export function openGame(data: GameData, storage: () => Store = () => localStorage) {
  const session = new Session(data)
  function read(): Status {
    let text, previous
    try {
      text = storage().getItem(KEY)
      if (text === null) previous = storage().getItem(PREVIOUS)
    } catch {
      return 'unavailable'
    }
    if (text !== null) return session.restore(text).accepted ? 'restored' : 'blocked'
    if (previous == null) return 'new'
    const actions = legacyActions(previous, data)
    if (!actions) return 'blocked'
    for (const action of actions) {
      if (!session.dispatch(action, session.current().revision).accepted) throw new Error('Ошибка переноса партии')
    }
    return 'migrated'
  }

  let status = read()
  // Не затираем партию, которую не смогли прочесть. После сбоя записи можно повторить попытку.
  let writable = status !== 'blocked' && status !== 'unavailable'
  function persist(): Status {
    const text = session.export()
    try {
      storage().setItem(KEY, text)
      return 'saved'
    } catch {
      return 'unavailable'
    }
  }

  if (status === 'migrated' && persist() !== 'saved') status = 'unavailable'

  // У каждой Session свой счётчик. Ревизия экрана растёт и при переключениях между ними.
  let revision = session.current().revision
  let copy: { session: Session; info: ReplayInfo } | null = null
  function returnToEnding(expected: number): boolean {
    if (!copy || expected !== revision) return false
    copy = null
    revision++
    return true
  }

  return {
    current() {
      const { view } = (copy?.session ?? session).current()
      const replay = copy && structuredClone(copy.info)
      return { view, revision, status, replay }
    },
    replay(from: ReplayFrom, expected: number): boolean {
      if (copy || expected !== revision || session.current().view.phase !== 'end') return false
      if (from !== 'key' && from !== 'defense') return false
      for (const entry of session.history()) {
        if (entry.view.phase !== from) continue
        const branch = new Session(data)
        if (!branch.restore(entry.checkpoint).accepted) return false
        copy = { session: branch, info: { from, original: null, cash: null } }
        revision++
        return true
      }
      return false
    },
    returnToEnding,
    dispatch(action: Action, expected: number): ReturnType<Session['dispatch']> & { status: Status } {
      if (expected !== revision) return { accepted: false, reason: 'stale', revision, status }
      const active = copy?.session ?? session
      const result = active.dispatch(action, active.current().revision)
      if (result.accepted) {
        revision++
        if (copy) {
          if (result.view.phase === 'end') {
            copy.info = {
              from: copy.info.from,
              original: projectScene(session.current().view, false),
              cash: { original: cashChoice(session), current: cashChoice(copy.session) },
            }
          }
        } else if (result.recorded && writable) status = persist()
      }
      return { ...result, revision, status }
    },
    reset(): Accepted & { status: Status } {
      if (returnToEnding(revision)) {
        return { ...session.current(), accepted: true, events: [], revision, status }
      }
      const result = session.reset()
      revision++
      writable = true
      status = persist()
      return { ...result, revision, status }
    },
  }
}
