import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { createPlayback, verdictFrame } from '../src/web/casefall/lifecycle.ts'

test('Восстановление и сокращённое движение сразу оставляют статичный результат', () => {
  for (const entry of ['restore', 'reduced'] as const) {
    for (const shot of [0, 4, 8, 'underline', 'ink', 'glass'] as const) {
      const show = createPlayback(shot, entry)
      assert.equal(show.phase, 'done')
      assert.equal(show.start(), false)
      assert.equal(show.frame(0), 'done')
      assert.equal(show.finish(), false)
    }
  }
})

test('Срок появляется целиком, у нулевого приговора нет оттиска', () => {
  for (let years = 0; years <= 10; years++) {
    const show = createPlayback(years, 'action')
    assert.equal(show.start(), true)
    assert.equal(show.start(), false)
    for (const seconds of [0, 4.679, 4.68, 5.349, 5.35, 6.899]) {
      const term = seconds < 4.68 ? null : years
      const stamped = years > 0 && seconds >= 5.35
      assert.deepEqual(verdictFrame(years, seconds), { term, stamped })
      assert.equal(show.frame(seconds), stamped ? 'seal' : term === null ? 'sheets' : 'printed')
    }
    assert.equal(show.frame(6.9), 'done')
    assert.equal(show.finish(), true)
  }
})

test('Ни пропуск при загрузке, ни запоздалый кадр не могут открыть показ заново', () => {
  for (const started of [true, false]) {
    const show = createPlayback(4, 'action')
    assert.equal(show.phase, 'loading')
    if (started) assert(show.start())
    assert(show.finish())
    const replay = createPlayback(8, 'action')
    assert(replay.start())
    assert(!show.start())
    assert(!show.finish())
    assert.equal(show.frame(4.68), 'done')
    assert.equal(replay.frame(4.68), 'printed')
    assert(replay.finish())
  }
})

test('У каждой миниатюры своя длительность, без срока и оттиска', () => {
  for (const [shot, end] of [['underline', 2.6], ['ink', 2.9], ['glass', 3]] as const) {
    const show = createPlayback(shot, 'action')
    assert(show.start())
    assert.equal(show.frame(end - 0.001), 'mini')
    assert.equal(show.frame(end), 'done')
    assert(show.finish())
  }
})
