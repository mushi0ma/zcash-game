import assert from 'node:assert/strict'
import { receipts } from '../../src/web/hunt/receipts.ts'
import { edge } from './Replay.mjs'

function compare(graph, hunt, observe = state => state) {
  const ids = [...hunt.pattern.txids, ...hunt.txs.map(t => t.txid).filter(id => !hunt.pattern.txids.includes(id))]
  assert.equal(hunt.pattern.txids.length, 3)
  assert.equal(new Set(ids).size, 4)
  const steps = new Map(ids.map((id, i) => ['Pick' + (i + 1), table => table.pick(id)]))
  steps.set('Reset', table => table.reset())

  function replay(path) {
    const table = receipts(hunt)
    for (const step of path) step(table)
    assert(Object.isFrozen(table.state) && Object.isFrozen(table.state.picks))
    const { picks, kind } = observe(table.state)
    assert(picks.length <= 3 && picks.every(id => ids.includes(id)))
    const cells = [0, 1, 2].map(i => ids.indexOf(picks[i]) + 1)
    return [...cells, kind].join('|')
  }

  const paths = new Map([[replay([]), []]])
  const actual = new Set()
  for (const [from, path] of paths) {
    for (const [name, step] of steps) {
      const next = [...path, step]
      const to = replay(next)
      const transition = edge(from, to, name)
      assert(graph.edges.has(transition), 'Receipts: ' + transition)
      actual.add(transition)
      if (!paths.has(to)) paths.set(to, next)
    }
  }
  assert.deepEqual(new Set(paths.keys()), graph.states)
  assert.deepEqual(actual, graph.edges)
}

export function checkReceiptsGraph(graph, { Session, data, projectScene }) {
  const session = new Session(data)
  const turn = session.dispatch({ type: 'continue' }, session.current().revision)
  assert(turn.accepted && turn.view.phase === 'hunt:target1')
  const { hunt } = projectScene(turn.view)
  const before = structuredClone(hunt)
  compare(graph, hunt)
  assert.deepEqual(hunt, before)
  // Один контроль преждевременно засчитывает пару, второй сбрасывает её после промаха.
  for (const corrupt of [
    state => state.kind === 'pair' ? { ...state, kind: 'solved' } : state,
    state => state.kind === 'miss' ? { kind: 'single', picks: state.picks.slice(2) } : state,
  ]) {
    assert.throws(() => compare(graph, hunt, corrupt), { code: 'ERR_ASSERTION', message: /^Receipts:/ })
  }
}
