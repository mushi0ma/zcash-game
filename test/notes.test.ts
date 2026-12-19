import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadData } from '../src/cli/data.ts'
import { PHASES, act, newGame, projectScene, view, type Action, type GameState, type SceneView } from '../src/game/engine.ts'
import { sceneActions, sceneAt } from '../src/game/scenes.ts'
import { errorNote, fieldNotes } from '../src/web/afterword/notes.ts'

const data = loadData()
const frame = (state: GameState, reveal = false) => projectScene(view(state, data), reveal)
const move = (state: GameState, action: Action) => act(state, action, data).state
const langs = ['ru', 'en'] as const

function address(f: SceneView, label: string) {
  assert.ok(f.hunt)
  const found = Object.keys(f.hunt.labels.addresses).find(a => f.hunt?.labels.addresses[a] === label)
  assert.ok(found)
  return found
}

test('all 13 public scenes have a goal and at least one note in both languages, without mutating the projection', () => {
  for (const phase of PHASES) {
    const f = frame(sceneAt(phase, data))
    const copy = structuredClone(f)
    for (const language of langs) {
      const { title, goal, entries } = fieldNotes(f, language)
      assert.ok(title && goal && entries.length)
      assert.ok(entries.every(e => e.title && e.text))
      if (language === 'en') assert.doesNotMatch(JSON.stringify(entries), /[а-яё]/iu)
      if (phase === 'hunt:target3') assert.doesNotMatch(JSON.stringify(entries), /TAZ|A\d|T\d|\d[.,]\d/)
    }
    assert.deepEqual(f, copy)
  }
})

test('wrong letters use the most recent reason, actual address, trust and attempts on the current desk', () => {
  const marat = sceneAt('hunt:target1', data)
  const timur = sceneAt('hunt:target2', data)
  for (const [initial, label, amount, day, reason] of [
    [marat, 'A2', 800000, '2026-02-23', 'day'],
    [marat, 'A2', 300000, '2026-02-23', 'amount'],
    [marat, 'A3', 300000, '2026-02-23', 'stranger'],
    [timur, 'A2', 600000, '2026-03-02', 'own'],
  ] as const) {
    const first = move(initial, { type: 'attack', as: address(frame(initial), label), amount, day })
    const second = move(first, { type: 'attack', as: address(frame(first), label), amount, day: initial === marat ? '2026-03-10' : '2026-03-24' })
    for (const [state, trust, left] of [[first, 40, 2], [second, 30, 1]] as const) {
      const f = frame(state)
      assert.equal(f.hunt?.tried.at(-1)?.reason, reason)
      for (const language of langs) {
        const [entry] = fieldNotes(f, language).entries
        assert.equal(entry.text, errorNote(reason, language))
        assert.ok(entry.mark?.includes(label))
        assert.deepEqual(entry.result?.match(/\d+/g)?.map(Number), [trust, left])
      }
    }
  }
  const own = move(timur, { type: 'attack', as: address(frame(timur), 'A2'), amount: 600000, day: '2026-03-02' })
  const other = move(own, { type: 'attack', as: address(frame(own), 'A3'), amount: 600000, day: '2026-03-02' })
  assert.equal(fieldNotes(frame(other), 'en').entries[0].text, errorNote('amount', 'en'))
})

test('Timur’s note waits for both confirmed inputs and follows the actual transaction labels in either order', () => {
  for (const open of ['A4', 'A2']) {
    const start = sceneAt('hunt:target2', data)
    const id = (label: string) => address(frame(start), label)
    const opened = move(start, { type: 'open', address: id(open) })
    const linked = move(opened, { type: 'link', a: id('A4'), b: id('A2') })
    const proven = frame(move(linked, { type: 'link', a: id('A4'), b: id('A1') }))
    for (const language of langs) {
      for (const state of [start, opened, linked]) {
        assert.doesNotMatch(JSON.stringify(fieldNotes(frame(state), language).entries), /A2|T\d/)
      }
      const [explanation] = fieldNotes(proven, language).entries
      assert.match(explanation.text, /A4.*A2/)
      assert.ok(proven.hunt)
      for (const tx of proven.hunt.txs.filter(t => t.from.length === 2)) {
        assert.ok(explanation.mark?.includes(proven.hunt.labels.transactions[tx.txid]))
      }
    }
  }
})

test('only the visible incoming memo adds a disclosure note, with no memo payload in the notebook', () => {
  for (const key of ['incoming', 'full', 'refuse'] as const) {
    const state = sceneAt('defense', data, { hide: 'together', key })
    const opened = frame(state, true)
    for (const language of langs) {
      assert.equal(fieldNotes(frame(state), language).entries.length, 1)
      const notes = fieldNotes(opened, language).entries
      assert.equal(notes.length, key === 'refuse' ? 1 : 2)
      if (key !== 'refuse') assert.match(notes[1].text, /memo/)
      assert.doesNotMatch(JSON.stringify(notes), /доля|share for both|0[.,]0001/i)
    }
    opened.graph.payments = opened.graph.payments.filter(p => p.to !== 'wallet:player')
    assert.equal(fieldNotes(opened, 'ru').entries.length, 1)
  }
})

test('costs reflect the offer and channel instead of the example balances', () => {
  for (const dest of ['drop', 'exchange'] as const) {
    const f = frame(sceneAt('key', data, { dest, hide: 'separate', receive: 'fresh' }))
    const [viewing, incoming, full] = fieldNotes(f, 'ru').entries
    assert.equal(viewing.mark, dest === 'exchange' ? 'Биржа' : 'Дроп')
    for (const [item, choice] of [[incoming, 'incoming'], [full, 'full']] as const) {
      const cost = f.decision?.options.find(o => o.id === choice)?.cost
      assert.ok(cost)
      assert.deepEqual(item.result?.match(/\d+/g)?.map(Number), [f.trust, cost.trust, cost.time])
    }
  }
})

test('one case at a time, 8 to 4 and 9 to 10, with no sentence disclosed during defense', () => {
  for (const [dest, key, before, after] of [['exchange', 'incoming', 8, 4], ['drop', 'full', 9, 10]] as const) {
    const state = sceneAt('defense', data, { dest, key, receive: 'same', hide: 'together', cash: 'now' })
    const court = move(state, { type: 'dispute', id: view(state, data).disputes[0].id })
    const end = frame(move(court, { type: 'continue' }))
    for (const language of langs) {
      assert.doesNotMatch(JSON.stringify(fieldNotes(frame(state), language)), /\d/)
      const ruling = fieldNotes(frame(court), language).entries[0]
      assert.deepEqual(ruling.mark?.match(/\d+/g)?.map(Number), [1, after])
      const [review] = fieldNotes(end, language).entries
      assert.deepEqual(review.mark?.match(/\d+/g)?.map(Number), [before, after])
      assert.match(review.text, after === 4 ? /[Оо]тмывание|laundering/ : /ложь|extra year/)
      assert.match(review.title, dest === 'drop' ? /Дроп|Mule/ : /Биржа|Exchange/)
    }
  }
})

test('zero years lists only the three charges that the objection actually removed', () => {
  const entries = sceneActions(new URLSearchParams('scene=defense&receive=fresh&dest=drop&hide=together&key=refuse&cash=later'), data)
  assert.ok(entries)
  const state = entries.reduce((s, a) => move(s, s.phase === 'hunt:target1' ? { type: 'delegate' } : a), newGame())
  const witness = view(state, data).disputes.find(d => d.kind === 'witness')
  assert.ok(witness)
  const court = frame(move(state, { type: 'dispute', id: witness.id }))
  assert.deepEqual(court.challenged?.weakened, ['fraud1', 'fraud2', 'group'])
  const [note] = fieldNotes(court, 'ru').entries
  assert.match(note.mark ?? '', /0 лет/)
  assert.match(note.text, /Марата.*Тимура.*сговор/)
  assert.doesNotMatch(note.text, /отмывание/i)
  assert.match(note.result ?? '', /0,00217 TAZ/)
})
