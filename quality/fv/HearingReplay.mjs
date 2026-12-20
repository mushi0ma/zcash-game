import assert from 'node:assert/strict'
import { sceneAt } from '../../src/game/scenes.ts'
import { advance, initialHearing } from '../../src/web/hearing-state.ts'
import { edge } from './Replay.mjs'

const steps = {
  AskWitness: { type: 'ask', topic: 'witness' },
  AskTrail: { type: 'ask', topic: 'trail' },
  Press: { type: 'press' },
  Back: { type: 'back' },
  ShowFirst: { type: 'show', index: 0 },
  ShowSecond: { type: 'show', index: 1 },
  SelectFirst: { type: 'select', index: 0 },
  SelectSecond: { type: 'select', index: 1 },
  Silence: { type: 'select', index: null },
  Confirm: { type: 'confirm' },
}

const documents = ['first', 'second']
function snapshot(draft) {
  // Не исключаем из сравнения незнакомые поля с исходом спора или скрытыми данными.
  assert.deepEqual(Reflect.ownKeys(draft).sort(), ['exhibited', 'index', 'notes', 'pressed', 'submitted', 'topic'], 'DraftFields: лишние или потерянные данные')
  assert(Object.isFrozen(draft))
  const { topic, pressed, exhibited, index, submitted, notes } = draft
  assert(Object.isFrozen(notes))
  assert.deepEqual(Reflect.ownKeys(notes).sort(), ['trail', 'witness'], 'DraftFields: в протоколе только уровни двух тем')
  assert([0, 1, 2].includes(notes.witness) && [0, 1, 2].includes(notes.trail))
  assert([null, 'witness', 'trail'].includes(topic))
  assert.equal(typeof pressed, 'boolean')
  assert.equal(typeof submitted, 'boolean')
  assert([null, 0, 1].includes(exhibited))
  assert([undefined, null, 0, 1].includes(index))
  const choice = index === undefined ? '-' : index === null ? 'silence' : documents[index]
  return [topic ?? '-', Number(pressed), exhibited === null ? '-' : documents[exhibited], choice,
    Number(submitted), notes.witness, notes.trail].join('|')
}

export function checkHearingGraph(graph, reduce = advance) {
  const start = initialHearing()
  assert.equal(snapshot(start), '-|0|-|-|0|0|0')
  const drafts = new Map([[snapshot(start), start]])
  const actual = new Set()
  for (const [from, draft] of drafts) {
    for (const [action, step] of Object.entries(steps)) {
      const next = reduce(draft, step, documents.length)
      if (draft.submitted) {
        assert.equal(next, draft, 'OneReply: ' + action + ' после отправки')
        if (step.type !== 'confirm') continue
      } else {
        if (action === 'Silence') assert.equal(next.index, null, 'ExitReachable: ' + from)
        if (next === draft) continue
      }
      const to = snapshot(next)
      assert(next.notes.witness >= draft.notes.witness && next.notes.trail >= draft.notes.trail,
        'NotesPersist: ' + action + ' удаляет полученные ответы')
      const transition = edge(from, to, draft.submitted ? 'RejectRepeat' : action)
      assert(graph.edges.has(transition), 'TLC Hearing: ' + transition)
      actual.add(transition)
      if (!drafts.has(to)) drafts.set(to, next)
    }
  }
  assert.deepEqual(new Set(drafts.keys()), graph.states)
  assert.deepEqual(actual, graph.edges)
}

// Перестановка двух ответов сохраняет неразмеченный граф. Проверяем и названия действий.
export function checkHearingControls(graph) {
  function reject(mutate, message) {
    const altered = (draft, step, count) => mutate(draft, step, advance(draft, step, count))
    assert.throws(() => checkHearingGraph(graph, altered), { code: 'ERR_ASSERTION', message })
  }
  reject((draft, step, next) => step === steps.Silence && draft.pressed ? draft : next, /^ExitReachable:/)
  reject((draft, step, next) => step === steps.Confirm && draft.submitted
    ? Object.freeze({ ...next }) : next, /^OneReply: Confirm/)
  reject((draft, step, next) => step.type === 'select' && step.index !== null
    ? Object.freeze({ ...next, index: 1 - step.index }) : next, /^TLC Hearing: .*SelectFirst/)
  reject((draft, step, next) => step.type === 'show' && next !== draft
    ? Object.freeze({ ...next, verdict: 'won' }) : next, /^DraftFields:/)
  reject((draft, step, next) => step === steps.Back && draft.pressed && !draft.submitted
    ? Object.freeze({ ...next, notes: initialHearing().notes }) : next, /^NotesPersist: Back/)
}

export function checkHiddenPair({ data, view, projectScene }) {
  const choices = { receive: 'fresh', dest: 'drop', hide: 'together', key: 'full', account: 'stay', cash: 'later' }
  const raw = view(sceneAt('defense', data, choices), data)
  const index = raw.disputes.findIndex(d => d.kind === 'key')
  assert.equal(index, 4, 'В контрольной партии ключ должен быть пятой уликой')
  const { a, b, kind, text } = raw.disputes[index]
  const check = frame => {
    assert.equal(frame.mode, 'public')
    assert.deepEqual(frame.disputes[index], { index, kind, text, pair: null, amounts: null }, 'HiddenPair: закрытая улика')
    assert(!JSON.stringify(frame).includes(b), 'HiddenPair: конец связи остался в проекции')
  }
  check(projectScene(raw))
  const opened = projectScene(raw, true)
  assert.deepEqual(opened.disputes[index].pair, [a, b])
  const closed = projectScene(raw, false)
  check(closed)
  const leaked = structuredClone(closed)
  leaked.disputes[index].pair = opened.disputes[index].pair
  assert.throws(() => check(leaked), { code: 'ERR_ASSERTION', message: /^HiddenPair:/ })
}

export function checkIncomingMemo({ data, view, projectScene }) {
  const choices = { receive: 'same', dest: 'exchange', hide: 'together', cash: 'now' }
  const opened = extra => projectScene(view(sceneAt('defense', data, { ...choices, ...extra }), data), true)
  const full = opened({ key: 'full', account: 'stay' })
  const outgoing = full.graph.payments.find(p => p.source === 'key' && p.txid === data.txids.accomplice_share)
  assert(outgoing?.memo && outgoing.to !== 'wallet:player')
  const txid = data.txids.accomplice_asks
  const received = data.disclose('incoming').txs.find(tx => tx.txid === txid).notes.find(n => n.direction === 'incoming')
  assert(received?.memo && received.memo !== outgoing.memo)
  const check = frame => {
    assert.equal(frame.mode, 'revealed')
    assert.equal(frame.access, 'incoming')
    const notes = frame.graph.payments.filter(p => p.source === 'key')
    assert.deepEqual(notes, [{
      kind: 'payment', source: 'key', from: 'tx:' + txid, to: 'wallet:player', txid, value: received.value, memo: received.memo,
    }], 'IncomingMemo: записка не соответствует входящему переводу')
    assert(!JSON.stringify(frame).includes(outgoing.memo), 'IncomingMemo: в проекции есть исходящая записка')
  }
  const incoming = opened({ key: 'incoming' })
  check(incoming)
  // Оставляем прежними идентификатор, направление, сумму и число записок.
  const leaked = structuredClone(incoming)
  leaked.graph.payments.find(p => p.source === 'key').memo = outgoing.memo
  assert.throws(() => check(leaked), { code: 'ERR_ASSERTION', message: /^IncomingMemo:/ })
}
