import assert from 'node:assert/strict'
import { turnPage } from '../../src/web/afterword/reader.ts'
import { edge } from './Replay.mjs'

const labels = {
  notes: 'Notes', epilogue: 'Epilogue', next: 'NextPage',
  back: 'Back', close: 'Close', redraw: 'Redraw',
}
const state = (ended, page) => Number(ended) + '|' + page

// Обходим код от обоих стартов независимо от TLC. Недоступные команды тоже дают дуги.
function compare(graph, turn) {
  const states = new Set()
  const edges = new Set()
  for (const ended of [false, true]) {
    const pages = new Set(['closed'])
    for (const page of pages) {
      const from = state(ended, page)
      states.add(from)
      for (const [event, label] of Object.entries(labels)) {
        const next = turn(page, event, ended)
        const step = edge(from, state(ended, next), label)
        assert(graph.edges.has(step), 'Reading: ' + step)
        edges.add(step)
        pages.add(next)
      }
    }
  }
  assert.deepEqual(states, graph.states, 'Reading: неполный набор состояний')
  assert.deepEqual(edges, graph.edges, 'Reading: неполный набор переходов')
}

const controls = [
  [false, 'closed', 'epilogue', 'first', 'ранний показ эпилога'],
  [true, 'second', 'back', 'closed', 'потерю первого кадра при возврате'],
  [true, 'first', 'close', 'first', 'невозможность сразу закрыть эпилог'],
  [false, 'notes', 'redraw', 'notes', 'старую записку после смены сцены'],
]

export function checkReadingGraph(graph) {
  compare(graph, turnPage)
  for (const [ended, from, action, to] of controls) {
    const mutant = (page, event, atEnd) => atEnd === ended && page === from && event === action
      ? to : turnPage(page, event, atEnd)
    const defect = edge(state(ended, from), state(ended, to), labels[action])
    assert.throws(() => compare(graph, mutant), { code: 'ERR_ASSERTION', message: 'Reading: ' + defect })
  }
}

export function reportReadingControls() {
  for (const [, , , , error] of controls) console.log('Отрицательный контроль · Reading обнаружил ' + error)
}
