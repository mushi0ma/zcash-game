// npm run play: вся игра в терминале, чтобы проверять логику без интерфейса.
// npm run play -- 1 2 1 …  ответы можно передать сразу
import { createInterface } from 'node:readline/promises'
import type { Graph } from '../core/types.ts'
import { ENDINGS, DECISIONS, TARGETS } from '../game/content.ts'
import { projectScene, type Action, type AttackResult } from '../game/engine.ts'
import { Session } from '../game/session.ts'
import { loadData, source } from './data.ts'

const data = loadData()
const rl = process.argv.length > 2 ? null : createInterface({ input: process.stdin, output: process.stdout })
const queue = process.argv.slice(2)
const pct = (x: number) => `${Math.round(x * 100)}%`
const taz = (z: number) => `${(z / 1e8).toFixed(8).replace(/\.?0+$/, '')} TAZ`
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
    if (a === undefined) {
      console.error('Ответы закончились до конца игры.')
      process.exit(1)
    }
    if (!rl) console.log('>', a)
    const n = Number(a)
    if (Number.isInteger(n) && n >= 1 && n <= options.length) return n - 1
  }
}

const ANSWERS: Record<AttackResult, string> = {
  ok: 'Верно.',
  own: 'Неверно: это адрес самой цели.',
  stranger: 'Неверно: этому получателю платили один раз.',
  amount: 'Неверная сумма.',
  day: 'Неверный день.',
}

console.log(`zcash-game, проверка логики. Расшифровка: ${source === 'live' ? 'настоящим ключом' : 'сохранённая'}`)
const session = new Session(data)
for (;;) {
  const { view: v, revision } = session.current()
  console.log(`\n── ${v.phase} · глазами: ${v.observer} · доверие сообщника ${v.trust}`)
  if (v.preview) console.log('   Зал суда · закрытые операции без установленной связи', v.preview.operations.map(() => '[????]').join('  '))
  const hunt = v.hunt && projectScene(v).hunt
  if (v.target) {
    const label = hunt ? hunt.labels.addresses[v.target.address] + ' · ' : ''
    console.log(`${TARGETS[v.target.id].name}. ${TARGETS[v.target.id].intel} Адрес ${label}${v.target.address.slice(0, 14)}…`)
  }
  if (hunt) {
    const { addresses, transactions } = hunt.labels
    for (const t of hunt.txs) {
      const date = new Date(t.at * 1000).toISOString().slice(0, 10)
      const from = t.from.map(a => addresses[a]).join(' + ')
      const to = t.to.map(o => `${addresses[o.address]}  ${taz(o.value)}`).join(', ')
      console.log(`   ${transactions[t.txid]} · ${date}  ${from} → ${to}`)
    }
    for (const pair of hunt.linked) console.log(`   один владелец: ${pair.map(a => addresses[a]).join(' и ')}`)
  } else if (v.phase !== 'end') show(v.graph)
  if (v.revealed && v.phase !== 'end') {
    console.log('  ── у следствия viewing key ──')
    show(v.revealed)
  }
  if (v.progress) console.log(`   Следствие: один и тот же человек ${pct(v.progress.linked)}, деньги прослежены ${pct(v.progress.traced)}, имя известно ${pct(v.progress.named)}`)
  if (v.time !== null && v.observer === 'investigator') console.log(`   Времени хватит на выводов частями: ${v.time}`)
  if (v.verdict) {
    for (const c of v.verdict.charges) console.log(`   ${c.status === 'proven' ? '■' : c.status === 'suspected' ? '▪' : '·'} ${c.name}: ${pct(c.confidence)}`)
    const m = v.verdict.money
    console.log(`   Украдено ${taz(m.stolen)}, выведено ${taz(m.out)}, осталось у игрока ${taz(m.kept)}${m.found ? ': деньги нашли и забрали' : ''}`)
    if (v.verdict.caught) console.log('   Защита отрицала то, что показал ключ. Срок больше.')
    if (v.phase === 'defense') console.log(`   Обвинение просит: ${v.verdict.years}`)
    else console.log(`   Приговор: ${v.verdict.years}. ${ENDINGS[v.verdict.ending]}`)
  }
  const baseline = v.yearsWithoutDispute
  if (baseline !== null) {
    console.log('Что тебя выдало:')
    console.log(`   Без возражения при тех же письмах и решениях — ${baseline} г.`)
    if (!v.lessons.length) console.log('   С этими письмами другие решения не сократили бы этот срок.')
    for (const l of v.lessons) {
      const decisions = l.decisions.map(({ id, chosen }) => {
        const label = Object.entries(DECISIONS[id].options).find(([option]) => option === chosen)?.[1] ?? chosen
        return `«${label}»`
      })
      console.log(`   Другой выбор вместо ${decisions.join(' и ')} мог сократить срок без возражения до ${baseline - l.yearsSaved} г.`)
    }
    break
  }

  let a: Action
  if (v.decision) {
    console.log(v.decision.question)
    a = { type: 'choose', option: v.decision.options[await ask(v.decision.options.map((o) => o.text))].id }
  } else if (hunt) {
    const h = hunt
    const seen = Object.keys(h.labels.addresses)
    const name = (a: string) => h.labels.addresses[a] + ' · ' + short(a)
    const closed = seen.filter((x) => !h.opened.includes(x))
    const pick = async (title: string, list: string[]) => (console.log(title), ask(list))
    const todo = await pick(`Осталось попыток: ${h.triesLeft}`, ['Написать жертве от чужого имени', 'Отметить: у двух адресов один владелец', ...closed.map((x) => `Открыть ${name(x)}`),
      'Передать дело Дамиру (его показания станут весомее)', ...(h.pattern ? ['Отправить по образцу без выбора даты'] : []),
      ...(h.offer ? ['Пообещать Дамиру показать поступления в обмен на помощь. Отказ позже усилит показания.'] : [])])
    if (todo === closed.length + 2) a = { type: 'delegate' }
    else if (todo === closed.length + 3 + Number(!!h.pattern)) a = { type: 'pact' }
    else if (todo === closed.length + 3) a = { type: 'pattern' }
    else if (todo > 1) a = { type: 'open', address: closed[todo - 2] }
    else if (todo === 1) a = { type: 'link', a: seen[await pick('Первый адрес', seen.map(name))], b: seen[await pick('Второй адрес', seen.map(name))] }
    else
      a = {
        type: 'attack',
        as: h.payees[await pick('От чьего имени?', h.payees.map((x) => `${name(x.address)}  платежей ${x.count}, всего ${taz(x.total)}`))].address,
        amount: h.amounts[await pick('На какую сумму?', h.amounts.map(taz))],
        day: h.days[await pick('Когда?', h.days)],
      }
  } else if (v.phase === 'defense') {
    console.log('Что оспорить?')
    const { disputes } = projectScene(v, true)
    const i = await ask(['Ничего', ...disputes.map(({ text, pair }) =>
      pair ? `${text} (${pair.map(short).join(' ~ ')})` : text)])
    a = { type: 'dispute', id: i ? v.disputes[i - 1].id : null }
  } else {
    if (v.target) console.log('Публичных платежей нет, зацепиться не за что.')
    await ask(['Дальше'])
    a = { type: 'continue' }
  }
  const r = session.dispatch(a, revision)
  if (!r.accepted) {
    console.log(`Нельзя: ${r.message ?? r.reason}.`)
    continue
  }
  for (const e of r.events) {
    if (e.type === 'dispute') console.log({ ok: 'Улика ослабла.', weak: 'Почти не подействовало.', caught: 'Ключ показал, что это ложь.' }[e.result])
    if (e.type === 'link') console.log(e.proven ? 'Засчитано: они тратили монеты вместе.' : 'Не доказано: в открытых операциях общего входа пока нет.')
    if (e.type === 'pact') console.log({ pending: 'Вы обещали показать поступления.', kept: 'Вы сдержали слово.', broken: 'Вы нарушили обещание.' }[e.status])
    if (e.type === 'delegate') console.log('Дамир берёт дело на себя.')
    if (e.type === 'attack') console.log(ANSWERS[e.result])
    if (e.type === 'out-of-tries') console.log('Попытки кончились.')
  }
}
rl?.close()
