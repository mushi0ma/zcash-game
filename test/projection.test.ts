import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadData } from '../src/cli/data.ts'
import { complete } from '../src/game/court.ts'
import { act, projectScene, view } from '../src/game/engine.ts'
import { sceneAt } from '../src/game/scenes.ts'

const data = loadData()

test('смена режима не открывает скрытые узлы и не меняет кадр контроллера', () => {
  const raw = view(sceneAt('defense', data, { key: 'full', hide: 'together' }), data)
  const before = structuredClone(raw)
  const hidden = raw.revealed?.nodes.find(n => !raw.graph.nodes.some(node => node.id === n.id))
  assert.ok(hidden)
  const scene = projectScene(raw)
  assert.ok(!('revealed' in scene))
  assert.equal(scene.mode, 'public')
  assert.ok(scene.canReveal)
  assert.ok(!JSON.stringify(scene).includes(hidden.id))
  const full = projectScene(raw, true)
  assert.equal(full.mode, 'revealed')
  assert.deepEqual(full.graph, raw.revealed)
  assert.deepEqual(projectScene(raw), scene)
  full.graph.nodes.pop()
  assert.deepEqual(raw, before)
  const key = view(sceneAt('key', data), data)
  assert.deepEqual(projectScene(key, true), projectScene(key))
})

test('подсветка не сокращает путь через скрытый узел и учитывает направление платежа', () => {
  const raw = view(sceneAt('court', data), data)
  assert.ok(raw.verdict)
  raw.graph = {
    nodes: ['a', 'b', 'c', 'd'].map(id => ({ kind: 'address', address: id, id, shielded: false })),
    links: [{ kind: 'link', a: 'b', b: 'a', confidence: 1, reasons: [] }],
    payments: [['a', 'c'], ['d', 'c'], ['d', 'a']].map(([from, to]) => ({
      kind: 'payment', from, to, value: 1, txid: 'tx', source: 'public',
    })),
  }
  raw.verdict.charges[0].path = ['b', 'a', 'secret', 'c', 'd', 'a']
  const charge = projectScene(raw).verdict?.charges[0]
  assert.ok(charge && !('path' in charge))
  assert.deepEqual(charge.edges, [['b', 'a'], ['d', 'a']])
})

test('одинаковая подпись двух улик сохраняет разные пары и разные исходы', () => {
  const state = sceneAt('defense', data, { receive: 'fresh', dest: 'exchange', hide: 'separate', key: 'refuse', cash: 'now' })
  const raw = view(state, data)
  const scene = projectScene(raw)
  const matches = scene.disputes.filter(d => scene.disputes.some(other => d.index !== other.index && d.text === other.text))
  assert.equal(matches.length, 2)
  assert.ok(matches.every(d => d.pair && !('id' in d)))
  assert.notDeepEqual(matches[0].pair, matches[1].pair)
  assert.deepEqual(matches.map(d => d.amounts), [
    { deposit: 785_000, withdrawal: 770_000 },
    { deposit: 1_185_000, withdrawal: 1_170_000 },
  ])
  const years = matches.map(({ index }) => {
    const reply = act(state, { type: 'dispute', id: raw.disputes[index].id }, data)
    return view(reply.state, data).verdict?.years
  })
  assert.deepEqual(years, [9, 7])
})

test('разбор сравнивает сроки без возражения даже после успешной защиты', () => {
  const state = sceneAt('defense', data, { receive: 'same', dest: 'exchange', hide: 'together', key: 'incoming', cash: 'now' })
  const defense = view(state, data)
  assert.equal(defense.yearsWithoutDispute, null)
  const finish = (id: string | null) => {
    const court = act(state, { type: 'dispute', id }, data).state
    assert.equal(projectScene(view(court, data)).yearsWithoutDispute, null)
    assert.equal(projectScene(view(court, data)).endingText, null)
    return view(act(court, { type: 'continue' }, data).state, data)
  }
  const argued = finish(defense.disputes[0].id)
  const silent = finish(null)
  assert.equal(argued.verdict?.years, 4)
  assert.equal(silent.verdict?.years, 8)
  assert.equal(argued.yearsWithoutDispute, silent.verdict?.years)
  assert.deepEqual(argued.lessons, silent.lessons)
  assert.equal(argued.lessons[0].yearsSaved, 4)
  const final = projectScene(argued)
  assert.ok(final.endingText)
  assert.equal(final.lessons[0].decisions[0].label, 'Всё сразу')
  for (const reveal of [false, true]) assert.equal(projectScene(argued, reveal).yearsWithoutDispute, 8)
})

test('скрытое время не вызывает ранний звуковой или визуальный сигнал', () => {
  const next = act(sceneAt('receive', data), { type: 'choose', option: 'same' }, data)
  assert.equal(view(next.state, data).time, null)
  assert.ok(!next.events.some(e => e.type === 'time'))
  const dest = act(next.state, { type: 'continue' }, data)
  assert.equal(view(dest.state, data).time, 1)
})

test('каждая защита проецирует только улики и участки пути на выбранной доске', () => {
  const routes = complete({})
  assert.equal(routes.length, 76)
  for (const choices of routes) {
    const raw = view(sceneAt('defense', data, choices), data)
    for (const reveal of [false, true]) {
      const scene = projectScene(raw, reveal)
      const graph = (reveal && raw.revealed) || raw.graph
      assert.deepEqual(scene.graph, graph)
      const ids = new Set(graph.nodes.map(n => n.id))
      const connections = new Set(graph.links.flatMap(({ a, b }) => [a + '|' + b, b + '|' + a]))
      assert.deepEqual(scene.disputes.map(({ amounts, ...item }) => item), raw.disputes.map(({ a, b, kind, text }, index) => ({
        index, kind, text, pair: ids.has(a) && ids.has(b) && connections.has(a + '|' + b) ? [a, b] : null,
      })))
      assert.equal(scene.access, choices.key)
      assert.equal(scene.challenged, null)
      for (const item of scene.disputes) {
        if (item.kind === 'amount') assert.ok(item.pair && item.amounts)
        else assert.equal(item.amounts, null)
      }
      for (const p of graph.payments) connections.add(p.from + '|' + p.to)
      assert.ok(scene.verdict && raw.verdict)
      for (const [i, charge] of raw.verdict.charges.entries()) {
        const pairs = charge.path.slice(1).map((b, j) => [charge.path[j], b])
        assert.deepEqual(scene.verdict.charges[i].edges,
          pairs.filter(([a, b]) => ids.has(a) && ids.has(b) && connections.has(a + '|' + b)))
      }
    }
  }
})

test('во всех ветках дела AQYL новые платежи и сравнение ключа не перенумеровывают адреса', () => {
  for (const choices of complete({})) {
    let s = sceneAt('dest', data, { receive: choices.receive })
    const seen = new Map<string, number>()
    for (;;) {
      const v = view(s, data)
      for (const reveal of [false, true, false]) {
        const scene = projectScene(v, reveal)
        const addresses = scene.graph.nodes.filter(n => n.kind === 'address')
        assert.deepEqual(new Set(Object.keys(scene.addressNumbers)), new Set(addresses.map(a => a.id)))
        assert.equal(new Set(Object.values(scene.addressNumbers)).size, addresses.length)
        for (const { id } of addresses) {
          if (seen.has(id)) assert.equal(scene.addressNumbers[id], seen.get(id), s.phase)
          else seen.set(id, scene.addressNumbers[id])
        }
      }
      if (s.phase === 'end') break
      if (v.decision) s = act(s, { type: 'choose', option: choices[v.decision.id]! }, data).state
      else s = act(s, s.phase === 'defense' ? { type: 'dispute', id: null } : { type: 'continue' }, data).state
    }
  }
})
