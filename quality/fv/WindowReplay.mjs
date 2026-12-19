import assert from 'node:assert/strict'
import { windowTurn } from '../../src/web/window-state.ts'
import { edge } from './Replay.mjs'

const steps = {
  Inspect: { type: 'inspect' },
  Continue: { type: 'next' },
  PickDrop: { type: 'pick', channel: 'drop' },
  PickExchange: { type: 'pick', channel: 'exchange' },
  Cancel: { type: 'cancel' },
  Confirm: { type: 'confirm' },
}

// Восстанавливаем кратчайший путь для каждой пробы, чтобы сравнивать и черновик, и реальные вызовы send.
function replay(path, create) {
  const moves = []
  const send = action => moves.push(action)
  let turn = create('hunt:target3', send)
  for (const step of path) {
    const before = turn.draft
    const count = moves.length
    turn.step(step)
    if (step.type === 'next' && before.kind === 'target') {
      assert.deepEqual(moves.slice(count), [{ type: 'continue' }], 'WindowContinue: пропуск или повтор перехода')
      assert.deepEqual(turn.draft, { kind: 'done' })
      for (const repeat of Object.values(steps)) turn.step(repeat)
      assert.equal(moves.length, count + 1, 'WindowRepeat: старый лист отправил ход')
      turn = create('dest', send)
    } else if (step.type === 'confirm' && before.kind === 'dest' && before.channel !== null) {
      assert.deepEqual(moves.slice(count), [{ type: 'choose', option: before.channel }], 'WindowCommit: неверный канал или число отправок')
      assert.deepEqual(turn.draft, { kind: 'done' })
    } else {
      assert.equal(moves.length, count, 'WindowLocal: просмотр или повтор отправил ход')
    }
  }

  const draft = turn.draft
  assert(Object.isFrozen(draft))
  const checked = draft.kind === 'target' ? Number(draft.checked) : 0
  const committed = moves[1]?.option ?? '-'
  return [draft.kind, checked, draft.channel ?? '-', committed, moves.length].join('|')
}

export function checkWindowGraph(graph, create = windowTurn) {
  const start = replay([], create)
  assert.equal(start, 'target|0|-|-|0')
  const paths = new Map([[start, []]])
  const actual = new Set()
  for (const [from, path] of paths) {
    for (const [name, step] of Object.entries(steps)) {
      const next = [...path, step]
      const to = replay(next, create)
      const repeat = from.startsWith('done|') && step.type === 'confirm'
      if (from === to && !repeat) continue
      const transition = edge(from, to, repeat ? 'RejectRepeat' : name)
      assert(graph.edges.has(transition), 'TLC Window: ' + transition)
      actual.add(transition)
      if (!paths.has(to)) paths.set(to, next)
    }
  }
  assert.deepEqual(new Set(paths.keys()), graph.states)
  assert.deepEqual(actual, graph.edges)
}

export function checkWindowControls(graph) {
  const swapped = (phase, send) => windowTurn(phase, action => send(action.type === 'choose'
    ? { type: 'choose', option: action.option === 'drop' ? 'exchange' : 'drop' } : action))
  const doubled = (phase, send) => windowTurn(phase, action => {
    send(action)
    if (action.type === 'continue') send(action)
  })
  const premature = (phase, send) => {
    const turn = windowTurn(phase, send)
    return {
      get draft() { return turn.draft },
      step(step) {
        turn.step(step)
        if (phase === 'dest' && step.type === 'pick') send({ type: 'choose', option: step.channel })
      },
    }
  }
  for (const [create, message] of [[swapped, /^WindowCommit:/], [doubled, /^WindowContinue:/], [premature, /^WindowLocal:/]]) {
    assert.throws(() => checkWindowGraph(graph, create), { code: 'ERR_ASSERTION', message })
  }
}
