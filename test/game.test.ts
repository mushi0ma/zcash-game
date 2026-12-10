// Вся игра на настоящих транзакциях testnet из data/.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { loadData, source } from '../src/cli/data.ts'
import { checkMemo } from '../src/core/memo.ts'
import { initSync, look } from '../src/reveal/reveal.js'
import type { Graph, PublicTx } from '../src/core/types.ts'
import { act, isDecision, newGame, restore, stepsOf, trustOf, view, type GameState } from '../src/game/engine.ts'
import { complete, courtFile, disputable, judge } from '../src/game/court.ts'

const data = loadData()
const t = (name: string, i = 0) => data.cast[name].taddrs[i]
const sealed = (g: Graph) => g.nodes.flatMap((n) => (n.kind === 'sealed' ? [n] : []))

/** Пройти игру действиями. Проверяет заодно, что каждая фаза показывается. */
function play(choices: GameState['choices'], see: (s: GameState) => void = () => {}, dispute: string | null = null): GameState {
  let s = newGame()
  for (let i = 0; s.phase !== 'end'; i++) {
    assert.ok(i < 30, 'игра зациклилась')
    see(s)
    if (s.phase === 'hunt:target1') s = act(s, { type: 'attack', as: t('target1_supplier') }, data).state
    else if (s.phase === 'hunt:target2') s = act(s, { type: 'attack', as: t('target2_supplier') }, data).state
    else if (isDecision(s.phase)) s = act(s, { type: 'choose', option: choices[s.phase]! }, data).state
    else if (s.phase === 'defense') s = act(s, { type: 'dispute', id: dispute }, data).state
    else s = act(s, { type: 'continue' }, data).state
  }
  see(s)
  return s
}
const at = (phase: string, choices: GameState['choices'] = {}) => {
  let found: GameState | undefined
  play(complete(choices)[0], (s) => { if (s.phase === phase) found = s })
  return found!
}

test('все прохождения доходят до приговора, все концовки достижимы', () => {
  const endings = new Set<string>()
  for (const choices of complete({})) {
    const s = play(choices, (x) => view(x, data))
    assert.deepEqual(s.choices, choices)
    const v = view(s, data).verdict!
    assert.ok(v.years > 0, 'чистой победы быть не должно')
    assert.ok(v.money.out > 0 && v.money.out < v.money.stolen)
    endings.add(v.ending)
  }
  assert.deepEqual([...endings].sort(), ['closed', 'full', 'needless', 'partial'])
})

test('за лишние годы всегда есть объяснение', () => {
  const all = complete({}).map((c) => play(c)).map((s) => view(s, data))
  const best = Math.min(...all.map((v) => v.verdict!.years))
  for (const v of all) if (v.verdict!.years > best) assert.ok(v.lessons.length > 0, JSON.stringify(v.verdict))
})

test('AQYL продвигается от решений игрока', () => {
  const see = (c: GameState['choices']) => view(at('key', c), data).progress!
  const open = see({ receive: 'same', dest: 'drop', hide: 'public' })
  assert.deepEqual([open.linked, open.traced, open.named], [1, 1, 0])
  assert.ok(see({ receive: 'same', dest: 'exchange', hide: 'public' }).named > 0.9)
  const hidden = { receive: 'fresh', dest: 'drop', hide: 'separate', key: 'refuse' }
  assert.deepEqual(see(hidden), { linked: 0, traced: 0, named: 0 })
  assert.ok(see({ ...hidden, hide: 'together' }).linked > 0.9)
})

test('первая цель: поставщик подходит, разовый магазин нет', () => {
  const s = at('hunt:target1')
  const miss = act(s, { type: 'attack', as: t('target1_shop') }, data)
  assert.equal(miss.state.phase, 'hunt:target1')
  assert.ok(trustOf(miss.state) < trustOf(s))
  assert.ok(miss.events.some((e) => e.type === 'attack' && e.result === 'stranger'))
  assert.throws(() => act(miss.state, { type: 'attack', as: t('target1_shop') }, data), 'второй раз за того же нельзя')
  assert.deepEqual(view(miss.state, data).attack.map((x) => x.tried), view(s, data).attack.map((x) => x.address === t('target1_shop')))
})

test('порядок вариантов не подсказывает ответ', () => {
  const lists = (['hunt:target1', 'hunt:target2'] as const).map((p) => view(at(p), data).attack)
  for (const list of lists) assert.deepEqual(list.map((x) => x.address), list.map((x) => x.address).sort())
})

test('вторая цель: ложный след это его собственный адрес', () => {
  const s = at('hunt:target2')
  const v = view(s, data)
  assert.equal(v.attack.length, 3)
  const decoy = act(s, { type: 'attack', as: t('target2_decoy') }, data)
  assert.ok(decoy.events.some((e) => e.type === 'attack' && e.result === 'own'))
  assert.ok(!('own' in v.attack[0]), 'подсказка не должна утечь в интерфейс')
})

test('третья цель: одни «????», атаковать некого', () => {
  const v = view(at('hunt:target3'), data)
  assert.equal(v.attack.length, 0)
  assert.equal(v.graph.payments.length, 0)
  assert.equal(sealed(v.graph).length, 2)
  assert.throws(() => act(at('hunt:target3'), { type: 'attack', as: t('target1_supplier') }, data))
})

test('полный ключ открывает все закрытые операции старого счёта', () => {
  const s = play({ receive: 'same', dest: 'drop', hide: 'together', key: 'full', account: 'stay', cash: 'later' })
  const v = view(s, data)
  // Остаются только две операции третьей цели: ключ чужого счёта не открывает.
  assert.equal(sealed(v.graph).filter((n) => n.opened).length, 0)
  assert.equal(sealed(v.revealed!).filter((n) => !n.opened).length, 2)
  assert.ok(v.revealed!.payments.some((p) => p.memo?.startsWith('Твоя доля')))
  assert.equal(v.verdict!.ending, 'full')
})

test('новый счёт старым ключом не открыть', () => {
  const s = play({ receive: 'same', dest: 'drop', hide: 'together', key: 'full', account: 'move', cash: 'later' })
  const v = view(s, data)
  const cash = stepsOf(s, data).filter((x) => x.id.startsWith('later_')).map((x) => data.txids[x.id])
  assert.equal(cash.length, 3)
  for (const n of sealed(v.revealed!)) if (cash.includes(n.txid)) assert.equal(n.opened, false)
  assert.equal(v.verdict!.ending, 'partial')
})

test('ключ на входящие выдаёт адреса и письмо Дамира, но не исходящие', () => {
  const s = play({ receive: 'fresh', dest: 'drop', hide: 'separate', key: 'incoming', cash: 'later' })
  const v = view(s, data)
  const memos = v.revealed!.payments.flatMap((p) => p.memo ?? [])
  assert.equal(memos.length, 1)
  assert.match(memos[0], /Скинь ключ/)
  assert.equal(v.verdict!.charges.find((c) => c.id === 'fraud2')!.status, 'proven')
  assert.equal(v.verdict!.charges.find((c) => c.id === 'laundering')!.status, 'none')
})

test('отказал в ключе: раскрытого графа нет', () => {
  const s = play({ receive: 'fresh', dest: 'drop', hide: 'separate', key: 'refuse', cash: 'later' })
  assert.equal(view(s, data).revealed, null)
  assert.equal(courtFile(s, data, true).keys.length, 0)
  assert.equal(judge(s, data).ending, 'closed')
})

test('действия не в свою фазу запрещены', () => {
  assert.throws(() => act(newGame(), { type: 'choose', option: 'same' }, data))
  assert.throws(() => act(at('receive'), { type: 'choose', option: 'toString' }, data))
})

test('защита: ложь против ключа прибавляет срок, чистой победы нет', () => {
  for (const choices of complete({})) {
    const s = at('defense', choices)
    const before = judge(s, data).years
    for (const x of disputable(s, data)) {
      const v = judge({ ...s, dispute: x.id }, data)
      assert.ok(v.years >= 2)
      assert.equal(v.caught, x.result === 'caught')
      assert.ok(v.caught ? v.years === before + 1 : v.years <= before)
      if (choices.key === 'refuse') assert.notEqual(x.result, 'caught', 'без ключа поймать на лжи нечем')
    }
  }
})

test('защита: верное возражение снимает обвинение', () => {
  const choices = { receive: 'fresh', dest: 'drop', hide: 'separate', key: 'refuse', cash: 'later' }
  const list = view(at('defense', choices), data).disputes
  assert.ok(!('result' in list[0]) && !('strength' in list[0]), 'исход не должен утечь в интерфейс')
  const damir = list.find((x) => x.text === 'Показания Дамира')!
  const silent = view(play(choices), data).verdict!
  const spoke = view(play(choices, undefined, damir.id), data).verdict!
  assert.ok(spoke.years < silent.years)
  assert.throws(() => act(at('defense', choices), { type: 'dispute', id: 'нет такой' }, data))
})

test('сохранение читается в любой фазе, испорченное отбрасывается', () => {
  for (const choices of complete({}))
    play(choices, (s) => assert.deepEqual(restore(JSON.stringify(s)), s))
  const s = at('hide')
  for (const bad of ['', 'null', '{}', '[]', JSON.stringify({ ...s, phase: 'нет' }), JSON.stringify({ ...s, choices: {} }),
    JSON.stringify({ ...s, choices: { ...s.choices, dest: 'toString' } }), JSON.stringify({ ...s, choices: { ...s.choices, key: 'full' } }),
    JSON.stringify({ ...s, wrong: { target1: 0, target2: 0 } })])
    assert.equal(restore(bad), null, bad)
})

test('ledger.json совпадает с байтами транзакций', () => {
  initSync({ module: readFileSync(new URL('../src/reveal/reveal_bg.wasm', import.meta.url)) })
  const seen = JSON.parse(look(readFileSync(new URL('../data/raw.json', import.meta.url), 'utf8'))) as PublicTx[]
  assert.equal(seen.length, data.ledger.length)
  const out = new Map(seen.flatMap((x) => x.vout.map((o) => [`${x.txid}:${o.index}`, o] as const)))
  seen.forEach((x, i) => {
    const l = data.ledger[i]
    assert.equal(x.txid, l.txid)
    assert.deepEqual(x.vout, l.vout)
    assert.deepEqual(x.shielded, l.shielded)
    assert.deepEqual(x.vin, l.vin.map(({ prevTxid, prevIndex }) => ({ prevTxid, prevIndex })))
    for (const v of l.vin) {
      const o = out.get(`${v.prevTxid}:${v.prevIndex}`)
      if (o) assert.deepEqual([o.address, o.value], [v.address, v.value])
    }
    const sum = (a: { value: number }[]) => a.reduce((n, y) => n + y.value, 0)
    assert.equal(sum(l.vin) + l.shielded.reduce((n, y) => n + y.valueBalance, 0) - sum(l.vout), l.fee)
  })
})

test('memo помещаются в 512 байт', () => {
  for (const s of data.steps) if ('memo' in s && s.memo) assert.equal(checkMemo(s.memo), null)
})

test('настоящая расшифровка совпадает с сохранённой', { skip: source === 'live' ? false : 'нет ключа' }, () => {
  const saved = JSON.parse(readFileSync(new URL('../data/disclosures.json', import.meta.url), 'utf8'))
  for (const k of ['full', 'incoming'] as const) assert.deepEqual(data.disclose(k), saved[k])
})
