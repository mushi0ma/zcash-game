import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadData } from '../src/cli/data.ts'
import { act, newGame, view } from '../src/game/engine.ts'
import { sceneActions, sceneAt, sceneFrom } from '../src/game/scenes.ts'

const data = loadData()

test('ссылка строит достижимый префикс с указанными решениями', () => {
  const query = new URLSearchParams('scene=court&receive=fresh&hide=separate&key=full&account=move&dispute=weak')
  const actions = sceneActions(query, data)
  assert.ok(actions)
  const s = actions.reduce((state, action) => act(state, action, data).state, newGame())
  assert.deepEqual(s, sceneFrom(query, data))
  assert.equal(s.phase, 'court')
  assert.equal(s.choices.account, 'move')
  assert.equal(s.choices.hide, 'separate')
  assert.ok(s.dispute)
  assert.equal(view(s, data).verdict?.caught, false)
  assert.equal(sceneActions(new URLSearchParams(), data), null)
  assert.deepEqual(sceneActions(new URLSearchParams('scene=prologue'), data), [])
})

test('ссылка отклоняет лишние, повторные, отсутствующие и неприменимые параметры', () => {
  for (const [query, field] of [
    ['scene=court&keey=refuse', 'keey'],
    ['scene=court&%73cene=end', 'scene'],
    ['scene=court&key=full&key=full', 'key'],
    ['scene=court&dispute=weak&dispute=ok', 'dispute'],
    ['key=full', 'scene'],
    ['scene=prologue&dispute=caught', 'dispute'],
    ['scene=defense&dispute=weak', 'dispute'],
    ['scene=receive&receive=fresh', 'receive'],
    ['scene=dest&key=full', 'key'],
    ['scene=court&key=incoming&account=move', 'account'],
    ['scene=end&hide=public&cash=later', 'cash'],
    ['scene=account&key=refuse', 'scene'],
  ]) {
    const params = new URLSearchParams(query)
    const message = new RegExp(`^${field}:`, 'u')
    assert.throws(() => sceneActions(params, data), { message })
    assert.throws(() => sceneFrom(params, data), { message })
  }
  assert.throws(() => sceneAt('key', data, { key: 'full' }), { message: /^key:/u })
})

test('ошибка ссылки сообщает имя параметра без введённого значения', () => {
  const sample = 'не показывать это значение\nдаже при ошибке'
  for (const field of ['scene', 'key', 'dispute', 'keey']) {
    const params = new URLSearchParams({ scene: 'court', [field]: sample })
    assert.throws(() => sceneFrom(params, data), (error) => {
      assert.ok(error instanceof Error)
      assert.ok(error.message.startsWith(`${field}:`))
      assert.ok(!error.message.includes(sample))
      return true
    })
  }
  const query = new URLSearchParams([['scene', 'court'], [sample, 'another value']])
  assert.throws(() => sceneActions(query, data), { message: 'неизвестный параметр сцены' })
})

test('недостижимая ранняя сцена не запрашивает раскрытие', () => {
  const withDisclosureCheck = { ...data, disclose: () => { assert.fail('запрошено раскрытие') } }
  const query = new URLSearchParams('scene=account&hide=public&key=full')
  assert.throws(() => sceneActions(query, withDisclosureCheck), { message: /^scene: до сцены нельзя дойти/u })
})
