import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadData } from '../src/cli/data.ts'
import { newGame } from '../src/game/engine.ts'
import { openGame } from '../src/web/game-save.ts'

const data = loadData()
const next = { type: 'continue' } as const
const v1 = 'zcash-game-save-v1'
const v2 = 'zcash-game-save-v2'

function local() {
  const records = new Map<string, string>()
  return { records, getItem: (k: string) => records.get(k) ?? null, setItem: (k: string, v: string) => records.set(k, v) }
}

test('автосохранение и перезагрузка восстанавливают View, отказ не записывается', () => {
  const store = local()
  const game = openGame(data, () => store)
  assert.equal(game.current().status, 'new')
  assert.ok(!game.dispatch(next, 1).accepted)
  assert.equal(store.records.size, 0)
  assert.equal(game.dispatch(next, 0).status, 'saved')
  assert.deepEqual(openGame(data, () => store).current().view, game.current().view)
})

test('v1 остаётся на месте, повреждённую запись заменяет только явный сброс', () => {
  const store = local()
  const previous = JSON.stringify(newGame())
  store.setItem(v1, previous)
  assert.equal(openGame(data, () => store).current().status, 'migrated')
  assert.equal(store.getItem(v1), previous)
  assert.ok(store.getItem(v2))
  store.setItem(v2, '!!!')
  const game = openGame(data, () => store)
  assert.equal(game.current().status, 'blocked')
  assert.ok(game.dispatch(next, 0).accepted)
  assert.equal(store.getItem(v2), '!!!')
  assert.equal(game.reset().status, 'saved')
  assert.equal(openGame(data, () => store).current().status, 'restored')
})

test('отказ в доступе и исчерпание квоты оставляют ход в памяти', () => {
  const denied = (): never => { throw new Error('запрещено') }
  for (const storage of [denied, () => ({ ...local(), setItem: denied })]) {
    const game = openGame(data, storage)
    const turn = game.dispatch(next, 0)
    assert.ok(turn.accepted)
    assert.equal(turn.view.phase, 'hunt:target1')
    assert.equal(turn.status, 'unavailable')
  }
})
