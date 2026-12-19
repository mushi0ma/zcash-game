import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadData } from '../src/cli/data.ts'
import { act, projectScene, view } from '../src/game/engine.ts'
import { complete } from '../src/game/court.ts'
import { sceneAt } from '../src/game/scenes.ts'
import { incomingNote, matchedReceipts, pronouncement, publicEpisodes } from '../src/web/casefall/model.ts'
import { frames } from '../src/web/casefall/frames.ts'

const data = loadData()
const episodes = publicEpisodes(data)

test('the pencil follows the selected receipts, including a reverse order and a later match', () => {
  const hunt = projectScene(view(sceneAt('hunt:target1', data), data)).hunt
  assert.ok(hunt)
  const [first, second, shop, last] = hunt.txs.map(t => t.txid)
  for (const picks of [[first], [first, first], [first, shop], [shop, last], [last, 'absent'], [first, second, last]]) {
    assert.equal(matchedReceipts(hunt, picks, 'ru'), null)
  }
  const pair = matchedReceipts(hunt, [last, first], 'en')
  assert.ok(pair?.kind === 'underline')
  assert.deepEqual(pair.receipts, [
    { serial: 'T4', day: '09.02.2026', time: '09:12 UTC', from: 'A1', to: 'A2', amount: '0.008 TAZ' },
    { serial: 'T1', day: '12.01.2026', time: '09:10 UTC', from: 'A1', to: 'A2', amount: '0.008 TAZ' },
  ])
})

test('only the visible incoming note from the proper account can be written onto the paper', () => {
  for (const choices of complete({})) {
    const raw = view(sceneAt('defense', data, choices), data)
    const open = projectScene(raw, true)
    assert.equal(incomingNote(projectScene(raw), 'ru'), null)
    assert.equal(pronouncement(open, episodes, 'ru'), null)
    const note = incomingNote(open, 'en')
    const source = open.graph.payments.find(p => p.source === 'key' && p.to === 'wallet:player' && p.memo)
    if (!source) {
      assert.equal(note, null)
      continue
    }
    assert.ok(note?.kind === 'ink')
    assert.equal(note.key, choices.key)
    assert.equal(note.previous, choices.account === 'move')
    assert.equal(note.amount, '0.0001 TAZ')
    assert.deepEqual(note.lines, ['This is less than we agreed on.', 'Send me the key. I’ll check for myself.'])
    const ru = incomingNote(open, 'ru')
    assert.ok(ru?.kind === 'ink')
    assert.equal(ru.lines.join(' '), source.memo)
    open.graph.payments = open.graph.payments.filter(p => p !== source)
    assert.equal(incomingNote(open, 'ru'), null)
  }
})

test('one defense, two outcomes. Only a successful challenge gets an ink mark', () => {
  const start = sceneAt('defense', data, { receive: 'same', dest: 'exchange', hide: 'together', key: 'incoming', cash: 'now' })
  for (const id of [null, view(start, data).disputes[0].id]) {
    const state = act(start, { type: 'dispute', id }, data).state
    const court = projectScene(view(state, data))
    const shot = pronouncement(court, episodes, 'ru')
    assert.ok(shot?.kind === 'verdict')
    assert.equal(shot.years, id === null ? 8 : 4)
    assert.deepEqual(shot.charges.filter(c => c.struck).map(c => c.id), id === null ? [] : ['laundering'])
    assert.deepEqual(shot.days, ['03.03.2026', '17.03.2026'])
    assert.deepEqual(shot.amounts, ['0,008 TAZ', '0,012 TAZ'])
    assert.equal(pronouncement(court, [], 'ru'), null)
    assert.equal(pronouncement(projectScene(view(act(state, { type: 'continue' }, data).state, data)), episodes, 'en'), null)
  }
})

test('a skipped frame cannot start another draw or leave a pending request', () => {
  const waiting = new Map<number, FrameRequestCallback>()
  const clock = {
    requestAnimationFrame(callback: FrameRequestCallback) { waiting.set(1, callback); return 1 },
    cancelAnimationFrame(id: number) { waiting.delete(id) },
  }
  const controller = new AbortController()
  const times: number[] = []
  frames(clock, 150, t => { times.push(t); if (t >= 5) controller.abort() }, controller.signal)
  const paint = waiting.get(1)!
  for (const time of [140, 4830, 5500, 7000]) paint(time)
  assert.deepEqual(times, [0, 4.68, 5.35])
  assert.equal(waiting.size, 0)
})
