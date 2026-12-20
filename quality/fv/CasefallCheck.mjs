import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import * as playback from '../../src/web/casefall/lifecycle.ts'
import { edge } from './Replay.mjs'

const miniatures = [['underline', 2.6], ['ink', 2.9], ['glass', 3]]
const hidden = 11

// По обе стороны каждой границы проверяем настоящее состояние показа и данные для печати.
function compare(graph, { createPlayback, verdictFrame }) {
  const states = new Set()
  const edges = new Set()
  let writes = 0
  const record = () => { writes++ }
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true, value: { setItem: record, removeItem: record, clear: record },
  })

  function trace(id, entry, points, exit) {
    const [shot, duration] = miniatures[id - 11] ?? [id, 6.9]
    let starts = 0, closes = 0
    let previous = [id, 'idle', hidden, 0, 0, 0].join('|')
    states.add(previous)
    const show = createPlayback(shot, entry.toLowerCase())

    function snapshot(seconds) {
      let stage = show.phase, term = hidden
      if (stage === 'playing') {
        stage = show.frame(seconds)
        if (typeof shot === 'number') {
          const draw = verdictFrame(shot, seconds)
          term = draw.term ?? hidden
          assert.equal(draw.stamped, stage === 'seal', 'Casefall: оттиск не соответствует фазе')
        }
      } else {
        assert.equal(show.frame(seconds), 'done', 'Casefall: кадр за пределами показа')
      }
      return [id, stage, term, starts, closes, writes].join('|')
    }

    function step(label, seconds = 0) {
      const next = snapshot(seconds)
      const transition = edge(previous, next, label)
      assert(graph.edges.has(transition), 'Casefall: ' + transition)
      edges.add(transition)
      states.add(next)
      previous = next
    }

    step(entry)
    for (const [label, seconds] of points) {
      if (label === 'Ready') starts += Number(show.start())
      else assert.equal(snapshot(seconds - 0.001), previous, 'Casefall: преждевременная смена кадра')
      step(label, seconds)
      starts += Number(show.start())
      step('LateReady', seconds)
    }
    if (exit === 'Finish') {
      assert.equal(snapshot(duration - 0.001), previous, 'Casefall: не удержан последний кадр')
      assert.equal(show.frame(duration), 'done', 'Casefall: показ не завершён')
    }
    if (exit) {
      closes += Number(show.finish())
      step(exit)
    }
    starts += Number(show.start())
    step('LateReady')
    closes += Number(show.finish())
    step('LateClose')
  }

  try {
    for (let id = 0; id <= 13; id++) {
      trace(id, 'Restore', [])
      trace(id, 'Reduced', [])
      const points = [['Ready', 0]]
      if (id <= 10) points.push(['PrintTerm', 4.68])
      if (id > 0 && id <= 10) points.push(['Stamp', 5.35])
      for (let i = 0; i <= points.length; i++) {
        for (const exit of ['Skip', 'Failure']) trace(id, 'Action', points.slice(0, i), exit)
      }
      trace(id, 'Action', points, 'Finish')
    }
    assert.deepEqual(states, graph.states, 'Casefall: неполный набор состояний')
    assert.deepEqual(edges, graph.edges, 'Casefall: неполный набор переходов')
  } finally {
    if (storage) Object.defineProperty(globalThis, 'localStorage', storage)
    else delete globalThis.localStorage
  }
}

const mutations = [
  ['Restore', "entry === 'action'", "entry !== 'reduced'", 'повтор анимации после загрузки'],
  ['Reduced', "entry === 'action'", "entry !== 'restore'", 'запуск при отключённом движении'],
  ['LateReady', "phase !== 'loading'", "phase === 'playing'", 'запоздалый запуск после закрытия'],
  ['Skip', "phase === 'done'", "phase !== 'playing'", 'невозможность пропуска во время загрузки'],
  ['Print', 'PRINT_AT = 4.68', 'PRINT_AT = 4.4', 'досрочную печать'],
  ['Term', '? years : null', '? years + 1 : null', 'неверный срок'],
  ['Seal', 'years > 0', 'years >= 0', 'удар при нуле лет'],
  ['Write', "phase = 'done'", "localStorage.clear(); phase = 'done'", 'обращение к записи при закрытии'],
]

export async function checkCasefallGraph(graph, scratch) {
  compare(graph, playback)
  const source = readFileSync(new URL('../../src/web/casefall/lifecycle.ts', import.meta.url), 'utf8')
  for (const [name, before, after] of mutations) {
    assert.equal(source.split(before).length, 2, 'Обновите отрицательный контроль Casefall ' + name)
    const path = join(scratch, 'casefall-' + name + '.ts')
    writeFileSync(path, source.replace(before, after))
    const mutant = await import(pathToFileURL(path))
    assert.throws(() => compare(graph, mutant), { code: 'ERR_ASSERTION', message: /^Casefall:/ })
  }
}

export function reportCasefallControls() {
  for (const [name, , , observation] of mutations) {
    console.log('Отрицательный контроль · Casefall' + name + ' обнаружил ' + observation)
  }
}
