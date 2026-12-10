// npm run play: вся игра в терминале, чтобы проверять логику без интерфейса.
// npm run play -- 1 2 1 …  ответы можно передать сразу
import { createInterface } from 'node:readline/promises'
import type { Graph } from '../core/types.ts'
import { ENDINGS, DECISIONS, TARGETS } from '../game/content.ts'
import { act, newGame, view, type Action } from '../game/engine.ts'
import { loadData, source } from './data.ts'

const data = loadData()
const rl = process.argv.length > 2 ? null : createInterface({ input: process.stdin, output: process.stdout })
const queue = process.argv.slice(2)
const pct = (x: number) => `${Math.round(x * 100)}%`
const taz = (z: number) => (z / 1e8).toFixed(4)
const short = (id: string) => (id.startsWith('person:') ? id.slice(7).toUpperCase() : id.startsWith('wallet:') ? `кошелёк ${id.slice(7)}` : id.replace(/^(addr|tx):/, '').slice(0, 10) + '…')

function show(g: Graph) {
  const seal = new Map(g.nodes.flatMap((n) => (n.kind === 'sealed' ? [[n.id, n.opened ? 'открыто' : '????'] as const] : [])))
  const name = (id: string) => (seal.has(id) ? `[${seal.get(id)} ${id.slice(3, 9)}]` : short(id))
  for (const p of g.payments) console.log(`   ${name(p.from)} → ${name(p.to)}  ${taz(p.value)}${p.memo ? `  «${p.memo}»` : ''}`)
  const linked = new Set(g.payments.flatMap((p) => [p.from, p.to]))
  const lone = [...seal.keys()].filter((id) => !linked.has(id)).length
  if (lone) console.log(`   ???? без связей: ${lone}`)
  for (const l of g.links) console.log(`   ${name(l.a)} ~ ${name(l.b)}  ${pct(l.confidence)}  (${[...new Set(l.reasons.map((r) => r.text))].join(', ')})`)
}

async function ask(options: string[]): Promise<number> {
  options.forEach((o, i) => console.log(`  ${i + 1}. ${o}`))
  for (;;) {
    const a = rl ? await rl.question('> ') : queue.shift()
    if (a === undefined) process.exit(0)
    if (!rl) console.log('>', a)
    const n = Number(a)
    if (Number.isInteger(n) && n >= 1 && n <= options.length) return n - 1
  }
}

console.log(`VIEWING KEY, проверка логики. Расшифровка: ${source === 'live' ? 'настоящим ключом' : 'сохранённая'}`)
let s = newGame()
for (;;) {
  const v = view(s, data)
  console.log(`\n── ${v.phase} · глазами: ${v.observer} · доверие Дамира ${v.trust}`)
  if (v.target) console.log(`${TARGETS[v.target.id].name}. ${TARGETS[v.target.id].intel} Адрес ${v.target.address.slice(0, 14)}…`)
  if (v.phase !== 'end') show(v.graph)
  if (v.revealed && v.phase !== 'end') {
    console.log('  ── у следствия viewing key ──')
    show(v.revealed)
  }
  if (v.progress) console.log(`   AQYL: один и тот же человек ${pct(v.progress.linked)}, деньги прослежены ${pct(v.progress.traced)}, имя известно ${pct(v.progress.named)}`)
  if (v.verdict) {
    for (const c of v.verdict.charges) console.log(`   ${c.status === 'proven' ? '■' : c.status === 'suspected' ? '▪' : '·'} ${c.name}: ${pct(c.confidence)}`)
    const m = v.verdict.money
    console.log(`   Украдено ${taz(m.stolen)}, выведено ${taz(m.out)}${m.found ? ', следствие нашло' : ''}`)
    if (v.verdict.caught) console.log('   Защита отрицала то, что показал ключ. Срок больше.')
    if (v.phase === 'defense') console.log(`   Обвинение просит: ${v.verdict.years}`)
    else console.log(`   Приговор: ${v.verdict.years}. ${ENDINGS[v.verdict.ending]}`)
  }
  if (v.phase === 'end') {
    console.log('Что тебя выдало:')
    for (const l of v.lessons)
      console.log(`   ${l.decisions.map((x) => `«${DECISIONS[x.id].options[x.chosen]}»`).join(' и ')}: лишних лет до ${l.yearsSaved}`)
    break
  }

  let a: Action
  if (v.decision) {
    console.log(v.decision.question)
    a = { type: 'choose', option: v.decision.options[await ask(v.decision.options.map((o) => o.text))].id }
  } else if (v.attack.length) {
    console.log('За кого себя выдать?')
    const left = v.attack.filter((x) => !x.tried)
    a = { type: 'attack', as: left[await ask(left.map((x) => `${x.address.slice(0, 12)}…  платежей ${x.count}, всего ${taz(x.total)}`))].address }
  } else if (v.phase === 'defense') {
    console.log('Что оспорить?')
    const i = await ask(['Ничего', ...v.disputes.map((x) => `${x.text} (${short(x.a)} ~ ${short(x.b)})`)])
    a = { type: 'dispute', id: i ? v.disputes[i - 1].id : null }
  } else {
    if (v.target) console.log('Публичных платежей нет, зацепиться не за что.')
    await ask(['Дальше'])
    a = { type: 'continue' }
  }
  const r = act(s, a, data)
  for (const e of r.events) if (e.type === 'dispute') console.log({ ok: 'Улика ослабла.', weak: 'Почти не подействовало.', caught: 'Ключ показал, что это ложь.' }[e.result])
  for (const e of r.events) if (e.type === 'attack') console.log({ ok: 'Сработало.', own: 'Это его же адрес. Он насторожился.', stranger: 'Этому получателю платили один раз. Не поверил.' }[e.result])
  s = r.state
}
rl?.close()
