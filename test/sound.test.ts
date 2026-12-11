// Звук: какие звуки играют после хода. Сам синтез проверяет /sound.html?check, в Node нет Web Audio.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadData } from '../src/cli/data.ts'
import { complete } from '../src/game/court.ts'
import { act, isDecision, newGame, PHASES, view, type GameEvent } from '../src/game/engine.ts'
import { sceneAt } from '../src/game/scenes.ts'
import { softClip } from '../src/sound/player.ts'
import { AMBIENCE, EFFECTS, effectsFor, MAX_AT_ONCE, type Effect } from '../src/sound/sounds.ts'

const data = loadData()

test('у каждого хода не больше двух звуков, и все они есть', () => {
  for (const choices of complete({}))
    for (const phase of PHASES) {
      if (!isDecision(phase) || choices[phase] === undefined) continue
      const before = Object.fromEntries(Object.entries(choices).slice(0, Object.keys(choices).indexOf(phase)))
      const s = sceneAt(phase, data, before)
      const ids = effectsFor(act(s, { type: 'choose', option: choices[phase]! }, data).events)
      assert.ok(ids.length >= 1 && ids.length <= MAX_AT_ONCE)
      assert.ok(ids.every((id) => id in EFFECTS))
    }
})

test('важный звук не теряется за остальными', () => {
  const p = { linked: 0, traced: 0, named: 0 }
  const events: GameEvent[] = [
    { type: 'phase', phase: 'court' }, { type: 'trust', from: 50, to: 20 }, { type: 'time', from: 2, to: 1 },
    { type: 'progress', from: p, to: { ...p, traced: 1 } }, { type: 'dispute', result: 'caught' },
  ]
  assert.deepEqual(effectsFor(events), ['disputeCaught', 'progressUp'])
  assert.deepEqual(effectsFor([]), [])
  assert.deepEqual(effectsFor([{ type: 'trust', from: 20, to: 50 }]), ['trustUp'])
})

test('для каждой сцены есть фон', () => {
  for (const phase of PHASES) assert.ok(view(sceneAt(phase, data), data).observer in AMBIENCE)
  assert.equal(view(newGame(), data).observer, 'player')
})

test('числа в рецептах допустимы', () => {
  for (const [id, s] of Object.entries<Effect>(EFFECTS)) {
    if ('file' in s) continue
    assert.ok(s.layers.length > 0, id)
    for (const l of s.layers) {
      assert.ok(l.attack > 0 && l.decay > 0 && l.gain > 0 && l.gain <= 1, id)
      // Съехать к нулю высота не может: Web Audio на этом падает.
      assert.ok([l.freq, l.to, l.filter?.freq, l.filter?.to].every((f) => f === undefined || f > 0), id)
      assert.ok(l.source === 'noise' || l.freq, `${id}: у тона нет высоты`)
    }
  }
})

test('срез пиков: тихое не трогает, громкое держит ниже 1', () => {
  const c = softClip()
  const at = (x: number) => c[Math.round(((x + 1) / 2) * (c.length - 1))]
  for (const x of [-0.5, -0.2, 0, 0.3, 0.55]) assert.ok(Math.abs(at(x) - x) < 1e-3, String(x))
  for (let i = 1; i < c.length; i++) assert.ok(c[i] >= c[i - 1])
  assert.ok(at(1) < 1 && at(1) > 0.9 && at(-1) > -1)
})
