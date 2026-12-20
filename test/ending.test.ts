import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadData } from '../src/cli/data.ts'
import { act, newGame, projectScene, view, type GameState } from '../src/game/engine.ts'
import { sceneActions, sceneAt } from '../src/game/scenes.ts'
import { endingStory } from '../src/web/afterword/ending.ts'

const data = loadData()

function delegated(route: string) {
  const actions = sceneActions(new URLSearchParams('scene=defense&receive=fresh&dest=drop&' + route), data)
  assert.ok(actions)
  return actions.reduce((state, action) =>
    act(state, state.phase === 'hunt:target1' ? { type: 'delegate' } : action, data).state, newGame())
}

function read(defense: GameState, choice: 'witness' | 'amount' | 'silence') {
  const material = view(defense, data)
  const dispute = material.disputes.find(d => d.kind === choice)
  if (choice !== 'silence') assert.ok(dispute)
  const court = act(defense, { type: 'dispute', id: dispute?.id ?? null }, data).state
  const end = view(act(court, { type: 'continue' }, data).state, data)
  const ru = endingStory(projectScene(end), 'ru')
  const en = endingStory(projectScene(end), 'en')
  assert.ok(ru && en)
  assert.equal(ru.ending, en.ending)
  assert.equal(endingStory(projectScene(material), 'ru'), null)
  assert.equal(endingStory(projectScene(view(court, data)), 'en'), null)
  assert.deepEqual(endingStory(projectScene(end, true), 'ru'), ru)
  return { ru, en }
}

test('an incoming key can complete the trail or leave a balance after an objection', () => {
  const complete = read(delegated('hide=public&key=incoming'), 'silence')
  assert.equal(complete.ru.ending, 'full')
  assert.equal(complete.ru.kept, '0 TAZ')
  assert.match(complete.ru.paragraphs[1], /вернут\?/)
  const same = sceneAt('defense', data, { receive: 'same', dest: 'exchange', hide: 'together', key: 'incoming', cash: 'now' })
  assert.equal(read(same, 'silence').ru.ending, 'needless')
  const part = read(same, 'amount')
  assert.equal(part.ru.ending, 'partial')
  assert.equal(part.ru.years, '4 года')
  assert.equal(part.en.kept, '0.0196 TAZ')
})

test('a fully visible transfer can end without seizure, even when one year remains', () => {
  const visible = read(delegated('hide=public&key=refuse'), 'witness')
  assert.equal(visible.ru.ending, 'closed')
  assert.equal(visible.ru.paragraphs[0], 'Я так и не дал Дамиру ключ. Деньги у меня изъять не смогли.')
  assert.equal(visible.ru.years, '1 год')
  assert.equal(visible.en.years, '1 year')
  assert.equal(visible.ru.kept, '0,01386 TAZ')
  const zero = read(delegated('hide=together&key=refuse&cash=later'), 'witness')
  assert.equal(zero.ru.ending, 'closed')
  assert.equal(zero.ru.years, '0 лет')
  assert.equal(zero.en.kept, '0.00217 TAZ')
})

test('the court can seize money without the key even when it changes the sentence', () => {
  const defense = sceneAt('defense', data, { receive: 'same', dest: 'exchange', hide: 'together', key: 'full', account: 'stay', cash: 'now' })
  const silence = read(defense, 'silence')
  const caught = read(defense, 'amount')
  assert.equal(caught.ru.ending, 'needless')
  assert.equal(caught.ru.years, '10 лет')
  assert.equal(silence.ru.years, '9 лет')
  assert.deepEqual(caught.ru.paragraphs, silence.ru.paragraphs)
  assert.match(caught.ru.paragraphs[0], /Чтобы изъять деньги, им хватило и других улик\./)
})
