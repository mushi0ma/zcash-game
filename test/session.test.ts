import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadData } from '../src/cli/data.ts'
import { complete } from '../src/game/court.ts'
import { act, newGame, view, type Action } from '../src/game/engine.ts'
import { sceneActions } from '../src/game/scenes.ts'
import { addresses, Session } from '../src/game/session.ts'

const data = loadData()
const next = { type: 'continue' } as const

test('два клика, повтор и перезапуск не переиспользуют ревизию', () => {
  const session = new Session(data)
  const accepted = session.dispatch(next, 0)
  assert.ok(accepted.accepted)
  assert.equal(accepted.events.length, 1)
  const copy = session.current()
  const hunt = copy.view.hunt!
  hunt.tried.push({ as: '', day: '', amount: 0, reason: 'day' })
  hunt.days.pop()
  assert.equal(session.current().view.hunt!.tried.length, 0)
  assert.equal(session.current().view.hunt!.days.length, 3)
  assert.deepEqual(session.dispatch(next, 0), { accepted: false, reason: 'stale', revision: 1 })
  const same = session.export()
  const link: Action = { type: 'link', a: hunt.opened[0], b: hunt.payees[0].address }
  const result = session.dispatch(link, 1)
  assert.ok(result.accepted)
  assert.deepEqual(result.events, [{ type: 'link', proven: false }])
  assert.equal(session.export(), same)
  assert.ok(!session.dispatch(link, 1).accepted)
  const restored = session.restore(same)
  assert.ok(restored.accepted)
  assert.deepEqual(restored.events, [])
  assert.ok(!session.dispatch(link, 2).accepted)
  session.reset()
  assert.ok(!session.dispatch(next, 3).accepted)
  assert.ok(session.dispatch(next, 4).accepted)
})

test('сохранение без адресов повторяет каждый ход 76 маршрутов, не публикует эффекты', () => {
  for (const choices of complete({})) {
    const session = new Session(data)
    let state = newGame()
    for (const action of sceneActions(new URLSearchParams({ scene: 'end', ...choices }), data)!) {
      state = act(state, action, data).state
      const turn = session.dispatch(action, session.current().revision)
      assert.ok(turn.accepted)
      const text = session.export()
      assert.ok(!text.includes(data.cast.target1.taddrs[0]))
      const replay = new Session(data).restore(text)
      assert.ok(replay.accepted)
      assert.deepEqual(replay.events, [])
      assert.deepEqual(replay.view, view(state, data))
    }
  }
})

test('подмена версии, данных, истории или снимка не повреждает текущую партию', () => {
  const session = new Session(data)
  session.dispatch(next, 0)
  const before = session.current()
  const good = JSON.parse(session.export())
  for (const bad of ['null', '{', '[]', ' '.repeat(100000), JSON.stringify(newGame()),
    ...[{ version: 0 }, { dataset: 'x' }, { dispute: 'x' }, { actions: [['continue'], ['continue']] },
      { actions: [['choose', ['same']]] }, { actions: [['continue', 7]] }, { actions: Array(1000).fill(['continue']) },
      { actions: [['continue'], ['open', 999]] }, { actions: [['continue'], ['link', 0, 0]] },
      { actions: [['continue'], ['attack', 0, -1, 0]] }].map((change) => JSON.stringify({ ...good, ...change }))]) {
    assert.equal(session.restore(bad).accepted, false)
    assert.deepEqual(session.current(), before)
  }
  assert.ok(!session.dispatch(next, 1).accepted)
  assert.deepEqual(session.current(), before)
})

test('при ошибке расчёта предыдущий экран и сохранение остаются доступными', () => {
  const broken = { ...data, disclose: (): never => { throw new Error('сбой источника') } }
  const session = new Session(broken)
  const actions = sceneActions(new URLSearchParams('scene=defense&hide=public&key=full'), data)!
  const key = actions.pop()!
  for (const action of actions) assert.ok(session.dispatch(action, session.current().revision).accepted)
  const before = session.current()
  const saved = session.export()
  assert.throws(() => session.dispatch(key, before.revision), /сбой источника/)
  assert.deepEqual(session.current(), before)
  assert.equal(session.export(), saved)
})

test('подмена скалярного решения массивом не проходит проверку ключа объекта', () => {
  const session = new Session(data)
  for (const action of sceneActions(new URLSearchParams('scene=receive'), data)!) {
    assert.ok(session.dispatch(action, session.current().revision).accepted)
  }
  const before = session.current()
  assert.ok(!session.dispatch(JSON.parse('{"type":"choose","option":["same"]}'), before.revision).accepted)
  assert.deepEqual(session.current(), before)
})

test('View не отдаёт ссылки на историю, дни и кэш уроков', () => {
  let state = newGame()
  for (const action of sceneActions(new URLSearchParams('scene=end'), data)!) {
    state = act(state, action, data).state
    const v = view(state, data)
    const expected = structuredClone(v)
    if (v.hunt) {
      v.hunt.days.pop()
      v.hunt.linked.push(['x', 'y'])
      v.hunt.tried.push({ as: '', amount: 0, day: '', reason: 'day' })
    }
    v.lessons.splice(0)
    assert.deepEqual(view(state, data), expected)
  }
})

test('открытия, подтверждённые связи и ошибки сохраняются по индексам доски', () => {
  const session = new Session(data)
  function move(action: Action) {
    const result = session.dispatch(action, session.current().revision)
    assert.ok(result.accepted)
    const text = session.export()
    const copy = new Session(data).restore(text)
    assert.ok(copy.accepted)
    assert.deepEqual(copy.view, result.view)
    return result.view
  }
  for (const action of sceneActions(new URLSearchParams('scene=hunt:target2'), data)!) move(action)
  const current = session.current().view.hunt!
  const a = current.opened[0]
  const b = addresses(current).find(x => x === data.cast.target2_b.taddrs[0])!
  const hunt = move({ type: 'open', address: b }).hunt!
  move({ type: 'link', a, b })
  const after = move({ type: 'attack', as: data.cast.target2_decoy.taddrs[0], amount: hunt.amounts[0], day: hunt.days[0] })
  assert.equal(after.hunt?.triesLeft, 2)
  assert.ok(!session.export().includes(b))
})
