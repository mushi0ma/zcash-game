import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadData } from '../src/cli/data.ts'
import { projectScene, type Action } from '../src/game/engine.ts'
import { sceneActions } from '../src/game/scenes.ts'
import { Session } from '../src/game/session.ts'
import { openGame, type ReplayFrom } from '../src/web/game-save.ts'

const data = loadData()
const v2 = 'zcash-game-save-v2'
const next: Action = { type: 'continue' }
const silent: Action = { type: 'dispute', id: null }
const choose = (option: string): Action => ({ type: 'choose', option })

function route(query: string) {
  const actions = sceneActions(new URLSearchParams('scene=end&' + query), data)
  assert.ok(actions)
  return actions
}

function send(game: ReturnType<typeof openGame>, action: Action) {
  const { revision } = game.current()
  const result = game.dispatch(action, revision)
  assert.ok(result.accepted)
  assert.equal(result.revision, revision + 1)
  assert.equal(game.current().revision, result.revision)
  return result.view
}

function store(save: string | null = null) {
  const calls: string[] = []
  return {
    calls,
    getItem(key: string) {
      calls.push('read ' + key)
      return key === v2 ? save : null
    },
    setItem(key: string, value: string) {
      calls.push('write ' + key)
      save = value
    },
  }
}

test('у всех четырёх финалов v2 обе точки повтора совпадают с пройденными сценами', () => {
  const paths = {
    full: 'receive=same&dest=drop&hide=together&key=full&account=stay&cash=later',
    partial: 'receive=fresh&dest=drop&hide=together&key=full&account=move&cash=later',
    closed: 'receive=fresh&dest=drop&hide=separate&key=refuse&cash=later',
    needless: 'receive=same&dest=exchange&hide=public&key=incoming',
  }
  const starts: ReplayFrom[] = ['key', 'defense']
  for (const [ending, query] of Object.entries(paths)) {
    const original = new Session(data)
    const turns = route(query).map(action => {
      const { view, revision } = original.current()
      assert.ok(original.dispatch(action, revision).accepted)
      return { view, action }
    })
    const final = original.current().view
    assert.equal(final.verdict?.ending, ending)
    const saved = original.export()
    const local = store(saved)
    const game = openGame(data, () => local)
    for (const from of starts) {
      assert.equal(game.current().replay, null)
      assert.ok(game.replay(from, game.current().revision))
      const first = turns.findIndex(turn => turn.view.phase === from)
      assert.ok(first >= 0)
      for (const { view, action } of turns.slice(first)) {
        assert.deepEqual(game.current().view, view)
        assert.deepEqual(game.current().replay, { from, original: null, cash: null })
        send(game, action)
      }
      const copy = game.current()
      assert.deepEqual(copy.view, final)
      const cash = new URLSearchParams(query).get('cash')
      assert.deepEqual(copy.replay, { from, original: projectScene(final, false), cash: { original: cash, current: cash } })
      assert.equal(copy.status, 'restored')
      assert.equal(game.replay(from, copy.revision), false)
      assert.ok(game.returnToEnding(copy.revision))
      assert.deepEqual(game.current().view, final)
    }
    assert.deepEqual(local.calls, ['read ' + v2])
    assert.equal(local.getItem(v2), saved)
  }
})

test('другой ответ в защите меняет срок только в копии, перезагрузка возвращает исходный финал', () => {
  const local = store()
  const game = openGame(data, () => local)
  for (const action of route('receive=same&dest=exchange&hide=together&key=incoming&cash=now')) {
    assert.equal(game.replay('key', game.current().revision), false)
    send(game, action)
  }
  const end = game.current()
  const calls = local.calls.slice()
  assert.equal(end.view.verdict?.years, 8)
  assert.ok(game.replay('defense', end.revision))
  const amount = game.current().view.disputes.find(d => d.kind === 'amount')
  assert.ok(amount)
  assert.equal(send(game, { type: 'dispute', id: amount.id }).verdict?.years, 4)
  assert.equal(game.current().replay?.original, null)
  assert.equal(send(game, next).verdict?.years, 4)
  assert.deepEqual(game.current().replay?.cash, { original: 'now', current: 'now' })
  const comparison = game.current().replay?.original
  assert.ok(comparison?.verdict)
  assert.equal(comparison.verdict.years, 8)
  assert.equal(comparison.mode, 'public')
  comparison.verdict.years = 0
  assert.deepEqual(game.current().replay?.original, projectScene(end.view))
  assert.deepEqual(local.calls, calls)
  const restored = openGame(data, () => local).current()
  assert.equal(restored.replay, null)
  assert.deepEqual(restored.view, end.view)
})

test('возврат доступен в каждой фазе, повтор из ключа сохраняет ошибку и обещание', () => {
  const local = store()
  const game = openGame(data, () => local)
  const pattern = send(game, next).hunt?.pattern
  assert.ok(pattern)
  send(game, { type: 'attack', as: pattern.as, amount: pattern.amount, day: '2026-02-23' })
  for (const action of [{ type: 'pact' }, { type: 'delegate' }, choose('fresh'), next, choose('drop'), choose('together')] satisfies Action[]) {
    send(game, action)
  }
  const key = game.current().view
  for (const action of [choose('refuse'), choose('later'), silent, next]) send(game, action)
  const original = game.current().view
  assert.equal(original.pact?.status, 'broken')
  const calls = local.calls.slice()
  const suffix = [choose('full'), choose('stay'), choose('now'), silent, next]
  for (let n = 0; n <= suffix.length; n++) {
    assert.ok(game.replay('key', game.current().revision))
    assert.deepEqual(game.current().view, key)
    for (const action of suffix.slice(0, n)) send(game, action)
    const current = game.current()
    if (n) assert.equal(current.view.pact?.status, 'kept')
    if (n === suffix.length) {
      assert.ok(current.replay?.cash)
      assert.equal(current.replay.cash.original, 'later')
      assert.equal(current.replay.cash.current, 'now')
      current.replay.cash.current = null
      assert.equal(game.current().replay?.cash?.current, 'now')
    } else {
      assert.deepEqual(current.replay, { from: 'key', original: null, cash: null })
    }
    assert.ok(game.returnToEnding(current.revision))
    assert.equal(game.current().revision, current.revision + 1)
    assert.deepEqual(game.current().view, original)
  }
  assert.deepEqual(local.calls, calls)
})

test('старые команды не переходят между копиями, сброс копии не стирает оригинал даже при отказе записи', () => {
  for (const status of ['saved', 'unavailable', 'blocked']) {
    const local = store(status === 'blocked' ? 'повреждено' : null)
    if (status === 'unavailable') local.setItem = key => {
      local.calls.push('write ' + key)
      throw new Error('нет места')
    }
    const game = openGame(data, () => local)
    for (const action of route('')) send(game, action)
    const end = game.current()
    const calls = local.calls.slice()
    assert.equal(end.status, status)
    assert.equal(game.returnToEnding(end.revision), false)
    assert.equal(game.replay('defense', end.revision - 1), false)
    assert.ok(game.replay('defense', end.revision))
    const first = game.current()
    assert.equal(first.revision, end.revision + 1)
    assert.equal(game.dispatch(silent, end.revision).accepted, false)
    assert.equal(game.dispatch(next, first.revision).accepted, false)
    assert.deepEqual(game.current(), first)
    const reset = game.reset()
    assert.equal(reset.revision, first.revision + 1)
    assert.deepEqual(reset.view, end.view)
    assert.equal(game.replay('defense', end.revision), false)
    assert.ok(game.replay('defense', reset.revision))
    const second = game.current()
    assert.equal(game.returnToEnding(first.revision), false)
    assert.deepEqual(game.dispatch(silent, first.revision), {
      accepted: false, reason: 'stale', revision: second.revision, status,
    })
    assert.deepEqual(game.current(), second)
    send(game, silent)
    assert.ok(game.returnToEnding(game.current().revision))
    assert.deepEqual(game.current().view, end.view)
    assert.deepEqual(local.calls, calls)
  }
})
