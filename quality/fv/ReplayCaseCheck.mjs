import assert from 'node:assert/strict'
import { sceneActions } from '../../src/game/scenes.ts'
import { openGame } from '../../src/web/game-save.ts'
import { edge } from './Replay.mjs'

const saveKey = 'zcash-game-save-v2'
const points = ['key', 'defense']
const silence = { type: 'dispute', id: null }
const labels = {
  full: 'Full', incoming: 'Incoming', refuse: 'Refuse',
  stay: 'Stay', move: 'Move', now: 'Now', later: 'Later',
}

function options(view) {
  if (view.decision) return view.decision.options.map(({ id }) => [labels[id], { type: 'choose', option: id }])
  if (view.phase === 'defense') return [
    ['Silence', silence],
    ...view.disputes.map(({ id }) => ['Dispute', { type: 'dispute', id }]),
  ]
  return view.canContinue ? [['Finish', { type: 'continue' }]] : []
}

// Эталонные префиксы строятся через act, без чтения истории или контрольных точек адаптера.
function scenario({ data, act, newGame, view, projectScene }, route) {
  const query = new URLSearchParams({ scene: 'end', receive: 'same', dest: 'exchange', hide: route, key: 'incoming' })
  if (route === 'together') query.set('cash', 'now')
  const values = new Map()
  const initial = openGame(data, () => ({
    getItem: key => values.get(key) ?? null,
    setItem: (key, text) => values.set(key, text),
  }))
  const starts = new Map()
  let state = newGame()
  for (const action of sceneActions(query, data)) {
    const frame = initial.current()
    for (const point of points) assert.equal(initial.replay(point, frame.revision), false, 'ReplayGate: до финала')
    assert.deepEqual(initial.current(), frame)
    if (points.includes(state.phase)) starts.set(state.phase, state)
    state = act(state, action, data).state
    assert(initial.dispatch(action, frame.revision).accepted)
  }
  const ending = view(state, data)
  assert.equal(ending.phase, 'end')
  assert.deepEqual(initial.current().view, ending)
  const saved = values.get(saveKey)
  assert.equal(JSON.parse(saved).version, 2)
  return { route, starts, state, saved, ending, original: projectScene(ending) }
}

function explore(runtime, sample, observed, decorate) {
  const { act, view, data } = runtime
  const { route, starts, saved, ending, original } = sample
  let writes = 0
  const values = new Map([[saveKey, saved]])
  const store = {
    getItem: key => values.get(key) ?? null,
    setItem(key, value) {
      writes++
      values.set(key, value)
    },
  }
  const load = () => openGame(data, () => store)
  const game = decorate(load(), store)
  let revision = game.current().revision

  function snapshot(frame, expected, state, origin, chosenKey) {
    assert.equal(writes, 0, 'ReplayWrites: вызов записи в копии')
    assert.equal(frame.status, 'restored')
    assert.equal(frame.replay?.from ?? 'main', origin, 'ReplayOrigin: неверная точка повтора')
    assert.deepEqual(frame.view, expected, 'ReplayPrefix: состояние расходится с act')
    const { phase, challenged, access } = frame.view
    const compare = origin !== 'main' && phase === 'end'
    const cash = compare ? { original: sample.state.choices.cash ?? null, current: state.choices.cash ?? null } : null
    const info = origin === 'main' ? null : { from: origin, original: compare ? original : null, cash }
    assert.deepEqual(frame.replay, info, compare ? 'ReplayOriginal: исходные данные изменены' : 'ReplayGate: раннее сравнение')
    const reply = phase === 'court' || phase === 'end' ? (challenged ? 'dispute' : 'silence') : '-'
    // До защиты вид ключа есть только в событии принятого решения.
    const key = access ?? chosenKey ?? '-'
    return [route, origin, phase, key, reply, Number(Boolean(frame.replay?.original)), writes].join('|')
  }

  function unchanged(frame, from, label) {
    assert.deepEqual(game.current(), frame, label + ': отказ изменил кадр')
    assert.equal(writes, 0, 'ReplayWrites: запись при отказе')
    observed.edges.add(edge(from, from, label))
  }

  function refusals(frame, from) {
    const stale = revision - 1
    const move = options(frame.view)[0]?.[1] ?? silence
    assert.equal(game.dispatch(move, stale).reason, 'stale', 'ReplayStale: принят устаревший ход')
    unchanged(frame, from, 'StaleTurn')
    for (const point of points) {
      assert.equal(game.replay(point, frame.replay ? revision : stale), false, 'ReplayGate: повтор внутри копии или со старого экрана')
      unchanged(frame, from, frame.replay ? 'RejectNested' : 'StaleStart')
    }
    assert.equal(game.returnToEnding(frame.replay ? stale : revision), false, 'ReplayStale: возврат с недействительного экрана')
    unchanged(frame, from, frame.replay ? 'StaleReturn' : 'RejectReturn')
    if (['court', 'end'].includes(frame.view.phase)) {
      assert.equal(game.dispatch(silence, revision).reason, 'invalid-action', 'ReplayAnswer: принят второй ответ')
      unchanged(frame, from, 'RejectReply')
    }
  }

  function enter(origin, actions) {
    assert.equal(game.replay(origin, revision), true, 'ReplayGate: потерян вход ' + origin)
    revision++
    let chosenKey
    for (const action of actions) {
      const result = game.dispatch(action, revision)
      assert.equal(result.accepted, true)
      revision++
      assert.equal(result.revision, revision)
      const choice = result.events.find(event => event.type === 'chose' && event.decision === 'key')
      if (choice) chosenKey = choice.option
    }
    const frame = game.current()
    assert.equal(frame.revision, revision)
    return { frame, chosenKey }
  }

  const base = game.current()
  const root = snapshot(base, ending, sample.state, 'main')
  observed.states.add(root)
  refusals(base, root)

  // Все конечные пути, в том числе разные счета, сроки и улики с общей проекцией графа.
  // Одна и та же вкладка многократно возвращается к оригиналу и запускает новый повтор.
  const paths = points.map(origin => ({
    origin, state: starts.get(origin), actions: [], from: root, label: origin === 'key' ? 'ReplayKey' : 'ReplayDefense',
  }))
  for (const { origin, state, actions, from, label } of paths) {
    const { frame, chosenKey } = enter(origin, actions)
    const to = snapshot(frame, view(state, data), state, origin, chosenKey)
    observed.edges.add(edge(from, to, label))
    if (!observed.states.has(to)) {
      observed.states.add(to)
      refusals(frame, to)
      observed.edges.add(edge(to, snapshot(load().current(), ending, sample.state, 'main'), 'Reload'))
      const reset = game.reset()
      revision++
      assert.equal(reset.revision, revision)
      assert.deepEqual(reset.view, ending)
      observed.edges.add(edge(to, snapshot(game.current(), ending, sample.state, 'main'), 'ResetCopy'))
      assert.equal(game.replay(origin, frame.revision), false, 'ReplayStale: старый экран открыл вторую копию')
      const second = enter(origin, actions)
      assert.deepEqual(second, { frame: { ...frame, revision }, chosenKey })
    }
    assert.equal(game.returnToEnding(revision), true, 'ReplayExit: нет возврата из ' + state.phase)
    const returned = game.current()
    revision++
    assert.equal(returned.revision, revision)
    observed.edges.add(edge(to, snapshot(returned, ending, sample.state, 'main'), 'ReturnToEnding'))
    for (const [name, action] of options(frame.view)) {
      paths.push({ origin, actions: [...actions, action], state: act(state, action, data).state, from: to, label: name })
    }
  }
}

export function checkReplayCaseGraph(graph, runtime) {
  const actual = { states: new Set(), edges: new Set() }
  const cases = ['public', 'together'].map(route => scenario(runtime, route))
  for (const sample of cases) explore(runtime, sample, actual, game => game)
  assert.deepEqual(actual.states, graph.states, 'ReplayCase: состояния TLC и адаптера различаются')
  assert.deepEqual(actual.edges, graph.edges, 'ReplayCase: размеченные переходы TLC и адаптера различаются')

  function reject(decorate, message) {
    const observed = { states: new Set(), edges: new Set() }
    assert.throws(() => explore(runtime, cases[0], observed, decorate), { code: 'ERR_ASSERTION', message })
  }
  reject(game => ({ ...game, replay: (at, rev) => game.replay(at === 'key' ? 'defense' : 'key', rev) }), /^ReplayOrigin:/)
  reject(game => ({ ...game, returnToEnding: () => game.returnToEnding(game.current().revision) }), /^ReplayStale:/)
  reject((game, store) => ({
    ...game,
    dispatch(action, revision) {
      const result = game.dispatch(action, revision)
      if (result.accepted && action.type === 'dispute') store.setItem(saveKey, cases[0].saved)
      return result
    },
  }), /^ReplayWrites:/)
  const alter = change => game => ({
    ...game,
    current() {
      const frame = game.current()
      if (frame.replay) change(frame)
      return frame
    },
  })
  reject(alter(({ replay }) => { replay.original = cases[0].original }), /^ReplayGate: раннее сравнение/)
  reject(alter(({ replay, view }) => {
    if (replay.original) replay.original = runtime.projectScene(view)
  }), /^ReplayOriginal:/)
}
