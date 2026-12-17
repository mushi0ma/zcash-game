import assert from 'node:assert/strict'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { edge, gameSnapshot, loadRecordedData } from './Replay.mjs'

export async function loadSession(root) {
  const data = await loadRecordedData(root)
  const { Session, addresses } = await import(pathToFileURL(join(root, 'src/game/session.ts')))
  const { act, newGame, view, projectScene } = await import(pathToFileURL(join(root, 'src/game/engine.ts')))
  return { Session, addresses, act, newGame, view, projectScene, data }
}

export function checkRoundTrips({ Session, act, newGame, view, projectScene, data }, representatives) {
  for (const [model, actions] of representatives) {
    const original = new Session(data)
    const history = []
    let state = newGame()
    let revision = original.current().revision
    for (const action of actions) {
      const expected = act(state, action, data)
      const turn = original.dispatch(action, revision)
      assert.equal(turn.accepted, true, model)
      assert.equal(turn.revision, revision + 1, model)
      assert.deepEqual(turn.events, expected.events, model)
      const recorded = !expected.events.some(e => e.type === 'link' && !e.proven)
      assert.equal(turn.recorded, recorded, model)
      if (recorded) {
        history.push({ action: action.type, events: expected.events, view: view(expected.state, data), checkpoint: original.export() })
      }
      state = expected.state
      revision = turn.revision
    }
    const expected = view(state, data)
    assert.equal(gameSnapshot(state, expected), model)
    assert.deepEqual(original.current(), { revision, view: expected }, model)

    const saved = original.export()
    const restored = new Session(data)
    const imported = restored.restore(saved)
    assert.deepEqual(imported, { accepted: true, revision: 1, view: expected, events: [] }, model)
    for (const reveal of [false, true, false]) {
      const scene = projectScene(imported.view, reveal)
      assert.deepEqual(scene, projectScene(expected, reveal), model)
      assert.equal('revealed' in scene, false, model)
      assert.equal(scene.mode, reveal && expected.revealed ? 'revealed' : 'public', model)
      assert.deepEqual(scene.graph, (reveal && expected.revealed) || expected.graph, model)
    }
    assert.deepEqual(restored.current(), { revision: 1, view: expected }, model)
    assert.deepEqual([...restored.history()], history, model)
    assert.equal(restored.export(), saved, model)
  }
}

const continueTurn = { type: 'continue' }
const revisionLimit = 4
const key = (revision, history) => [revision, history].join('|')

function snapshot(session) {
  return { frame: session.current(), saved: session.export() }
}

function assertRejected(session, before, result, reason, label) {
  const { message, ...refusal } = result
  assert.deepEqual(refusal, { accepted: false, reason, revision: before.frame.revision }, label)
  if (reason === 'invalid-action') assert.ok(typeof message === 'string' && message.length > 0, label)
  else assert.equal(message, undefined, label)
  assert.deepEqual(snapshot(session), before, label)
}

export function checkStaleAfterReset({ Session, data }) {
  const session = new Session(data)
  const previous = session.current().revision
  assert.equal(session.reset().revision, previous + 1)
  const before = snapshot(session)
  const result = session.dispatch(continueTurn, previous)
  assertRejected(session, before, result, 'stale', 'StaleTurn: ход со страницы до сброса')
}

function sampleHistories({ addresses, act, newGame, view, data }) {
  const start = newGame()
  const started = act(start, continueTurn, data)
  const hunt = view(started.state, data).hunt
  const seen = addresses(hunt)
  const index = seen.findIndex((address) => !hunt.opened.includes(address))
  assert(index >= 0, 'Сессия: нужен видимый неоткрытый адрес')
  const open = { type: 'open', address: seen[index] }
  const opened = act(started.state, open, data)
  const states = [start, started.state, opened.state]
  const moves = [['continue'], ['open', index]]
  const plays = [{ action: continueTurn, events: started.events }, { action: open, events: opened.events }]
  const save = (actions) => ({ version: 2, dataset: data.dataset, actions })
  assert.match(data.dataset, /^[0-9a-f]{64}$/)

  function unprovenLink(state, current) {
    if (!current.hunt) return undefined
    const known = addresses(current.hunt)
    for (const [i, a] of known.entries()) {
      for (const b of known.slice(i + 1)) {
        const action = { type: 'link', a, b }
        const result = act(state, action, data)
        if (result.events.some((event) => event.type === 'link' && !event.proven)) {
          assert.deepEqual(result.state, state)
          return { action, events: result.events }
        }
      }
    }
    assert.fail('Сессия: нужна неподтверждённая пара адресов')
  }

  const histories = states.map((state, history) => {
    const current = view(state, data)
    return {
      view: current,
      saved: JSON.stringify(save(moves.slice(0, history))),
      play: plays[history],
      noChange: unprovenLink(state, current),
    }
  })
  const badSaves = [
    ['{', 'invalid-save'],
    [JSON.stringify({ ...save(moves), version: '2' }), 'version'],
    [JSON.stringify({ ...save(moves), dataset: '0'.repeat(64) }), 'dataset'],
    [JSON.stringify(save([['continue'], ['continue']])), 'invalid-save'],
  ]
  return { histories, badSaves }
}

function operations(revision, history, { histories, badSaves }) {
  const { play, noChange } = histories[history]
  const writes = []
  if (revision < revisionLimit) {
    if (play) writes.push({
      label: 'Play', run: (session) => session.dispatch(play.action, revision), history: history + 1, events: play.events,
    })
    if (noChange) writes.push({
      label: 'NoChange', run: (session) => session.dispatch(noChange.action, revision), history, events: noChange.events,
    })
    writes.push({ label: 'ResetSession', run: (session) => session.reset(), history: 0, events: [] })
    for (const [index, item] of histories.entries()) {
      writes.push({ label: 'ImportHistory', run: (session) => session.restore(item.saved), history: index, events: [] })
    }
  }

  const staleAction = (play ?? noChange).action
  const rejects = []
  for (let requested = 0; requested <= revisionLimit; requested++) {
    if (requested !== revision) rejects.push({
      label: 'StaleTurn', run: (session) => session.dispatch(staleAction, requested), reason: 'stale',
    })
  }
  const invalidAction = history === 0 ? { type: 'dispute', id: null } : continueTurn
  rejects.push({
    label: 'InvalidTurn', run: (session) => session.dispatch(invalidAction, revision), reason: 'invalid-action',
  })
  for (const [text, reason] of badSaves) {
    rejects.push({ label: 'InvalidSave', run: (session) => session.restore(text), reason })
  }
  return [...writes, ...rejects]
}

export function checkSessionGraph(runtime, graph) {
  const { Session, data } = runtime
  const samples = sampleHistories(runtime)
  const paths = new Map([[key(0, 0), []]])
  const actualEdges = new Set()

  for (const [from, path] of paths) {
    const [revision, history] = from.split('|').map(Number)
    for (const operation of operations(revision, history, samples)) {
      const session = new Session(data)
      for (const step of path) step.run(session)
      const before = snapshot(session)
      const expectedBefore = samples.histories[history]
      assert.deepEqual(before, { frame: { revision, view: expectedBefore.view }, saved: expectedBefore.saved }, from)
      const result = operation.run(session)
      const label = operation.label + ': ' + from
      let target = history
      if (operation.reason) {
        assertRejected(session, before, result, operation.reason, label)
      } else {
        target = operation.history
        const expected = samples.histories[target]
        const frame = { revision: revision + 1, view: expected.view }
        const turn = operation.label === 'Play' || operation.label === 'NoChange'
        const record = turn ? { recorded: target !== history } : {}
        assert.deepEqual(result, { ...frame, accepted: true, ...record, events: operation.events }, label)
        assert.deepEqual(snapshot(session), { frame, saved: expected.saved }, label)
      }

      const to = key(session.current().revision, target)
      const transition = edge(from, to, operation.label)
      assert(graph.edges.has(transition), 'TLC Session: ' + transition)
      actualEdges.add(transition)
      if (!paths.has(to)) paths.set(to, [...path, operation])
    }
  }

  assert.deepEqual(new Set(paths.keys()), graph.states)
  assert.deepEqual(actualEdges, graph.edges)
}
