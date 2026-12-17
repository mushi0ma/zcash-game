import type { Action, GameData } from '../game/engine.ts'
import { legacyActions } from '../game/legacy.ts'
import { Session } from '../game/session.ts'

const KEY = 'zcash-game-save-v2'
const PREVIOUS = 'zcash-game-save-v1'
type Store = Pick<Storage, 'getItem' | 'setItem'>
type Status = 'new' | 'restored' | 'migrated' | 'blocked' | 'unavailable' | 'saved'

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
  return {
    current: () => ({ ...session.current(), status }),
    dispatch(action: Action, revision: number) {
      const result = session.dispatch(action, revision)
      if (result.accepted && status !== 'blocked' && status !== 'unavailable') status = persist()
      return { ...result, status }
    },
    reset() {
      const result = session.reset()
      status = persist()
      return { ...result, status }
    },
  }
}
