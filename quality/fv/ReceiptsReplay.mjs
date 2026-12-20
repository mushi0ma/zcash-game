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
    for (const name of path) steps.get(name)(table)
    assert(Object.isFrozen(table.state) && Object.isFrozen(table.state.picks))
    const { picks, kind } = observe(table.state, path)
    assert(picks.length <= 3 && picks.every(id => ids.includes(id)))
    const cells = [0, 1, 2].map(i => ids.indexOf(picks[i]) + 1)
    return [...cells, kind].join('|')
  }

  const start = replay([])
  const paths = new Map([[start, []]])
  const actual = new Set()

  function follow(from, path) {
    const to = replay(path)
    const transition = edge(from, to, path.at(-1))
    if (!graph.edges.has(transition)) assert.fail('Receipts: ' + path.join(' → ') + ' · ' + transition)
    actual.add(transition)
    return to
  }

  for (const [from, path] of paths) {
    for (const name of steps.keys()) {
      const next = [...path, name]
      const to = follow(from, next)
      if (!paths.has(to)) paths.set(to, next)
    }
  }
  assert.deepEqual(new Set(paths.keys()), graph.states)
  assert.deepEqual(actual, graph.edges)

  // После снятия чека или сброса один и тот же стол достижим с разной историей.
  function prefixes(from, path) {
    let count = 1
    if (path.length === 7) return count
    for (const name of steps.keys()) {
      const next = [...path, name]
      count += prefixes(follow(from, next), next)
    }
    return count
  }
  assert.equal(prefixes(start, []), 97_656)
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
  // Два нажатия возвращают пустой стол. Третье должно снова закрепить чек.
  const lostThird = (state, path) => path.length === 3 && path.every(name => name === 'Pick1')
    ? { kind: 'empty', picks: [] } : state
  assert.throws(() => compare(graph, hunt, lostThird), {
    code: 'ERR_ASSERTION', message: /^Receipts: Pick1 → Pick1 → Pick1 · /,
  })
}
