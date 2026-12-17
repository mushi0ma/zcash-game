import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadData } from '../src/cli/data.ts'
import { newGame } from '../src/game/engine.ts'
import { sceneActions } from '../src/game/scenes.ts'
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

test('неподтверждённая связь даёт отклик без записи и не мешает следующему сохранению', () => {
  const store = local()
  const writes: string[] = []
  let fail = false
  const game = openGame(data, () => ({
    getItem: store.getItem,
    setItem(key, value) {
      writes.push(key)
      if (fail) throw new Error('квота исчерпана')
      store.setItem(key, value)
    },
  }))
  const start = game.dispatch(next, 0)
  assert.ok(start.accepted && start.view.hunt)
  const { opened, payees } = start.view.hunt
  const b = payees[0].address
  fail = true
  const result = game.dispatch({ type: 'link', a: opened[0], b }, start.revision)
  assert.ok(result.accepted)
  assert.deepEqual(result.events, [{ type: 'link', proven: false }])
  assert.equal(result.revision, start.revision + 1)
  assert.deepEqual(writes, [v2])
  assert.equal(result.status, 'saved')
  fail = false
  const open = { type: 'open', address: b } as const
  assert.equal(game.dispatch(open, start.revision).accepted, false)
  assert.equal(game.dispatch(open, result.revision).status, 'saved')
  assert.deepEqual(writes, [v2, v2])
  assert.deepEqual(openGame(data, () => store).current().view.hunt?.opened, [...opened, b])
})

test('после временного отказа записи следующий ход сохраняет всю партию', () => {
  const store = local()
  let full = true
  const game = openGame(data, () => ({
    getItem: store.getItem,
    setItem(key, value) {
      if (full) throw new Error('квота исчерпана')
      store.setItem(key, value)
    },
  }))
  const start = game.dispatch(next, 0)
  assert.ok(start.accepted && start.view.hunt)
  assert.equal(start.status, 'unavailable')
  full = false
  const turn = game.dispatch({ type: 'open', address: start.view.hunt.payees[0].address }, start.revision)
  assert.ok(turn.accepted)
  assert.equal(turn.status, 'saved')
  assert.deepEqual(openGame(data, () => store).current().view, turn.view)
})

test('после отказа чтения прежнюю партию можно заменить только явным сбросом', () => {
  const store = local()
  store.setItem(v2, 'прежняя партия')
  const game = openGame(data, () => ({
    getItem() { throw new Error('чтение запрещено') },
    setItem: store.setItem,
  }))
  assert.equal(game.dispatch(next, 0).status, 'unavailable')
  assert.equal(store.getItem(v2), 'прежняя партия')
  assert.equal(game.reset().status, 'saved')
  assert.equal(openGame(data, () => store).current().view.phase, 'prologue')
})

function reloadScene(query: string) {
  const store = local()
  const game = openGame(data, () => store)
  const actions = sceneActions(new URLSearchParams(query), data)
  assert.ok(actions)
  for (const action of actions) assert.ok(game.dispatch(action, game.current().revision).accepted)
  const restored = openGame(data, () => store).current()
  assert.equal(restored.status, 'restored')
  assert.equal(restored.revision, 1)
  return restored.view
}

test('выбор счёта восстанавливается до раскрытия графа и отсутствует при пропуске вопроса', () => {
  for (const account of ['stay', 'move']) {
    const frame = reloadScene('scene=cash&key=full&hide=separate&account=' + account)
    assert.equal(frame.account, account)
    assert.equal(frame.revealed, null)
  }
  assert.equal(reloadScene('scene=account').account, null)
  assert.equal(reloadScene('scene=cash&key=incoming').account, null)
  assert.equal(reloadScene('scene=defense&hide=public&key=full').account, null)
})

test('после загрузки суд и финал различают три результата возражения и молчание', () => {
  assert.equal(reloadScene('scene=defense').verdict?.disputeResult, null)
  for (const phase of ['court', 'end']) {
    for (const result of ['ok', 'weak', 'caught', null]) {
      const query = 'scene=' + phase + (result ? '&dispute=' + result : '')
      const { verdict } = reloadScene(query)
      assert.equal(verdict?.disputeResult, result)
      assert.equal(verdict?.caught, result === 'caught')
    }
  }
})
