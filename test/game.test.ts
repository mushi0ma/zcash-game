// Вся игра на настоящих транзакциях testnet из data/.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { loadData, reveal, source } from '../src/cli/data.ts'
import { checkMemo } from '../src/core/memo.ts'
import type { Graph, PublicTx } from '../src/core/types.ts'
import { act, isDecision, newGame, PHASES, stepsOf, trustOf, view, type GameState } from '../src/game/engine.ts'
import { legacyActions } from '../src/game/legacy.ts'
import { PROVEN } from '../src/game/content.ts'
import { sceneAt, sceneFrom } from '../src/game/scenes.ts'
import { complete, courtFile, disputable, judge } from '../src/game/court.ts'

const data = loadData()
const restore = (text: string) => legacyActions(text, data)?.reduce((state, action) => act(state, action, data).state, newGame()) ?? null
const t = (name: string, i = 0) => data.cast[name].taddrs[i]
const sealed = (g: Graph) => g.nodes.flatMap((n) => (n.kind === 'sealed' ? [n] : []))

const RIGHT = {
  target1: { type: 'attack', as: t('target1_supplier'), amount: 800_000, day: '2026-03-03' },
  target2: { type: 'attack', as: t('target2_supplier'), amount: 1_200_000, day: '2026-03-17' },
} as const
const open = (s: GameState, who: string) => act(s, { type: 'open', address: t(who) }, data).state
const link = (s: GameState, a: string, b: string) => act(s, { type: 'link', a: t(a), b: t(b) }, data)
const counts = (s: GameState) => Object.fromEntries(view(s, data).hunt!.payees.map((p) => [Object.keys(data.cast).find((n) => t(n) === p.address), p.count]))

/** Пройти игру действиями. Проверяет заодно, что каждая фаза показывается. */
function play(choices: GameState['choices'], see: (s: GameState) => void = () => {}, dispute: string | null = null): GameState {
  let s = newGame()
  for (let i = 0; s.phase !== 'end'; i++) {
    assert.ok(i < 30, 'игра зациклилась')
    see(s)
    if (s.phase === 'hunt:target1') s = act(s, RIGHT.target1, data).state
    else if (s.phase === 'hunt:target2') s = act(s, RIGHT.target2, data).state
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

test('следствие продвигается от решений игрока', () => {
  const see = (c: GameState['choices']) => view(at('key', c), data).progress!
  const open = see({ receive: 'same', dest: 'drop', hide: 'public' })
  assert.deepEqual([open.linked, open.traced, open.named], [1, 1, 0])
  assert.ok(see({ receive: 'same', dest: 'exchange', hide: 'public' }).named > 0.9)
  const hidden = { receive: 'fresh', dest: 'drop', hide: 'separate', key: 'refuse' } as const
  assert.deepEqual(see(hidden), { linked: 0, traced: 0, named: 0 })
  assert.ok(see({ ...hidden, hide: 'together' }).linked > 0.9)
})

test('письмо: ошибка в имени, сумме и дне даёт разный ответ', () => {
  const s = at('hunt:target1')
  const send = (x: object) => act(s, { ...RIGHT.target1, ...x }, data)
  for (const [x, result] of [[{ as: t('target1_shop') }, 'stranger'], [{ amount: 300_000 }, 'amount'], [{ day: '2026-03-10' }, 'day']] as const) {
    const miss = send(x)
    assert.equal(miss.state.phase, 'hunt:target1')
    assert.ok(trustOf(miss.state) < trustOf(s))
    assert.ok(miss.events.some((e) => e.type === 'attack' && e.result === result), result)
    assert.equal(view(miss.state, data).hunt!.triesLeft, 2)
    assert.throws(() => act(miss.state, { ...RIGHT.target1, ...x }, data), 'то же письмо второй раз')
  }
  assert.equal(send({}).state.phase, 'hunt:target2')
  assert.throws(() => send({ amount: 1 }))
  assert.throws(() => send({ day: '2026-01-01' }))
})

test('три неудачи: игра идёт дальше', () => {
  let s = at('hunt:target1')
  for (const day of ['2026-02-23', '2026-03-10']) s = act(s, { ...RIGHT.target1, day }, data).state
  const last = act(s, { ...RIGHT.target1, amount: 300_000 }, data)
  assert.equal(last.state.phase, 'hunt:target2')
  assert.ok(last.events.some((e) => e.type === 'out-of-tries'))
  assert.deepEqual(restore(JSON.stringify(last.state)), last.state)
})

test('вторая цель: ложный след вскрывает только расследование', () => {
  let s = at('hunt:target2')
  // С одного адреса самым частым получателем кажется приманка.
  assert.deepEqual(counts(s), { target2_decoy: 3, target2_supplier: 2 })
  assert.throws(() => open(s, 'target2_tax'), 'этого адреса ещё не видно')
  assert.equal(link(s, 'target2', 'target2_decoy').state.board.linked.length, 0, 'перевод ещё не значит общий владелец')
  const bait = act(s, { ...RIGHT.target2, as: t('target2_decoy') }, data)
  assert.ok(bait.events.some((e) => e.type === 'attack' && e.result === 'own'))

  s = link(s, 'target2', 'target2_b').state
  s = open(s, 'target2_b')
  assert.deepEqual(counts(s), { target2_decoy: 3, target2_supplier: 3, target2_tax: 1 })
  s = link(s, 'target2_b', 'target2_decoy').state
  assert.deepEqual(counts(s), { target2_supplier: 3, target2_tax: 1 })
  assert.deepEqual(restore(JSON.stringify(s)), s)
  assert.equal(act(s, RIGHT.target2, data).state.phase, 'receive')
})

test('интерфейс не получает готового ответа', () => {
  for (const p of ['hunt:target1', 'hunt:target2'] as const) {
    const { hunt, graph } = view(at(p), data)
    assert.deepEqual(hunt!.payees.map((x) => x.address), hunt!.payees.map((x) => x.address).sort())
    assert.ok(hunt!.payees.every((x) => !('own' in x)))
    assert.equal(graph.links.length, 0, 'общего владельца отмечает игрок')
  }
})

test('верное письмо повторяет настоящие платежи жертвы', () => {
  for (const v of ['target1', 'target2'] as const) {
    const bills = data.steps.flatMap((s) => (s.id.startsWith(`t${v.slice(-1)}_invoice`) && !s.hidden ? [s] : []))
    assert.ok(bills.every((b) => Math.round(Number(b.taz) * 1e8) === RIGHT[v].amount))
    assert.ok(view(at(`hunt:${v}`), data).hunt!.days.includes(RIGHT[v].day))
  }
})

test('третья цель: одни «????», атаковать некого', () => {
  const v = view(at('hunt:target3'), data)
  assert.equal(v.hunt, null)
  assert.equal(v.graph.payments.length, 0)
  assert.equal(sealed(v.graph).length, 2)
  assert.throws(() => act(at('hunt:target3'), RIGHT.target1, data))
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
  const s = play({ receive: 'fresh', dest: 'drop', hide: 'together', key: 'full', account: 'move', cash: 'later' })
  const v = view(s, data)
  const cash = stepsOf(s, data).filter((x) => x.id.startsWith('later_')).map((x) => data.txids[x.id])
  assert.equal(cash.length, 3)
  for (const n of sealed(v.revealed!)) if (cash.includes(n.txid)) assert.equal(n.opened, false)
  assert.equal(v.verdict!.ending, 'partial')
})

test('ключ на входящие выдаёт адреса и письмо сообщника, но не исходящие', () => {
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

test('слабое возражение не меняет приговор', () => {
  for (const choices of complete({})) {
    const s = at('defense', choices)
    for (const x of disputable(s, data)) if (x.result === 'weak') assert.equal(judge({ ...s, dispute: x.id }, data).years, judge(s, data).years, x.text)
  }
})

test('время: общий адрес, осторожность и отказ сообщнику оставляют меньше выводов', () => {
  const base = { receive: 'fresh', dest: 'exchange', cash: 'later' } as const
  const run = (c: GameState['choices']) => {
    const s = play({ ...base, ...c })
    return [view(s, data).time, stepsOf(s, data).filter((x) => x.id.startsWith('later_')).length]
  }
  assert.deepEqual(run({ hide: 'together', key: 'full', account: 'move' }), [3, 3])
  assert.deepEqual(run({ hide: 'together', key: 'incoming' }), [2, 2])
  assert.deepEqual(run({ hide: 'separate', key: 'incoming' }), [1, 1])
  assert.deepEqual(run({ receive: 'same', hide: 'together', key: 'incoming' }), [1, 1])
  assert.deepEqual(run({ receive: 'same', hide: 'together', key: 'full', account: 'move' }), [2, 2])
  assert.deepEqual(run({ hide: 'separate', key: 'refuse' }), [1, 1])
  const r = act(at('hide', { receive: 'fresh' }), { type: 'choose', option: 'separate' }, data)
  assert.ok(r.events.some((e) => e.type === 'time' && e.from === 2 && e.to === 1))
})

test('деньги: дроп берёт долю, найденное забирают', () => {
  const cash = { receive: 'fresh', hide: 'separate', key: 'refuse', cash: 'now' } as const
  const drop = judge(play({ ...cash, dest: 'drop' }), data).money
  assert.equal(drop.kept, Math.round(drop.out * 0.7))
  for (const c of complete({})) {
    const v = judge(play(c), data)
    const proven = v.charges.find((x) => x.id === 'laundering')!.confidence >= PROVEN
    assert.equal(v.money.kept === 0, proven)
  }
})

test('одного лучшего прохождения нет: меньше срок, меньше денег', () => {
  const runs = complete({}).flatMap((c) => {
    const s = at('defense', c)
    return [null, ...disputable(s, data).map((x) => x.id)].map((dispute) => judge({ ...s, dispute }, data))
  })
  const best = new Map<number, number>()
  for (const v of runs) best.set(v.years, Math.max(best.get(v.years) ?? 0, v.money.kept))
  const [two, three, four] = [2, 3, 4].map((y) => best.get(y)!)
  assert.ok(two < three && three < four, `${two} ${three} ${four}`)
})

test('защита: верное возражение снимает обвинение', () => {
  const choices = { receive: 'fresh', dest: 'drop', hide: 'separate', key: 'refuse', cash: 'later' } as const
  const list = view(at('defense', choices), data).disputes
  assert.ok(!('result' in list[0]) && !('strength' in list[0]), 'исход не должен утечь в интерфейс')
  const accomplice = list.find((x) => x.text === 'Показания сообщника')!
  const silent = view(play(choices), data).verdict!
  const spoke = view(play(choices, undefined, accomplice.id), data).verdict!
  assert.ok(spoke.years < silent.years)
  assert.throws(() => act(at('defense', choices), { type: 'dispute', id: 'нет такой' }, data))
})

test('старый снимок принимается только после проверки достижимости', () => {
  for (const choices of complete({})) {
    const end = play(choices)
    assert.deepEqual(restore(JSON.stringify(end)), end)
  }
  const s = at('hide')
  for (const bad of ['', 'null', '{}', '[]', JSON.stringify({ ...s, phase: 'нет' }), JSON.stringify({ ...s, choices: {} }),
    JSON.stringify({ ...s, choices: { ...s.choices, dest: 'toString' } }), JSON.stringify({ ...s, choices: { ...s.choices, key: 'full' } }),
    JSON.stringify({ ...s, wrong: { target1: 0, target2: 0 } }), JSON.stringify({ ...s, board: undefined }),
    JSON.stringify({ ...s, board: { opened: [1], linked: [] } }), JSON.stringify({ ...s, wrong: { target1: ['x'], target2: [] } })])
    assert.equal(restore(bad), null, bad)
})

test('ledger.json совпадает с байтами транзакций', { skip: reveal ? false : 'модуль не собран: pnpm wasm' }, () => {
  const seen = JSON.parse(reveal!.look(readFileSync(new URL('../data/raw.json', import.meta.url), 'utf8'))) as PublicTx[]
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

test('настоящая расшифровка совпадает с сохранённой', { skip: source === 'live' ? false : 'нет ключа или модуля' }, () => {
  const saved = JSON.parse(readFileSync(new URL('../data/disclosures.json', import.meta.url), 'utf8'))
  for (const k of ['full', 'incoming'] as const) assert.deepEqual(data.disclose(k), saved[k])
})

test('сцены: в любую фазу можно попасть сразу', () => {
  for (const phase of PHASES) {
    const s = sceneAt(phase, data)
    assert.equal(s.phase, phase)
    assert.deepEqual(restore(JSON.stringify(s)), s)
    assert.deepEqual(s.wrong, { target1: [], target2: [] })
  }
})

test('сцены: параметры адреса', () => {
  const from = (q: string) => sceneFrom(new URLSearchParams(q), data)
  assert.equal(from(''), null)
  const s = from('scene=court&receive=fresh&hide=separate&key=full')!
  assert.deepEqual([s.phase, s.choices.receive, s.choices.hide, s.choices.key], ['court', 'fresh', 'separate', 'full'])
  assert.equal(view(from('scene=court&dispute=caught')!, data).verdict!.caught, true)
  assert.throws(() => from('scene=cort'), /есть prologue/)
  assert.throws(() => from('scene=court&key=toString'), /есть full, incoming, refuse/)
  assert.throws(() => from('scene=account&key=refuse'), /нельзя дойти/)
  assert.throws(() => from('scene=court&key=refuse&dispute=caught'), /нельзя дойти/)
  assert.throws(() => from('scene=end&hide=public&cash=later'), /нельзя дойти/)
})
