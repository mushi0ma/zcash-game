import { CHARGES, complete, DECISIONS, DISPUTE, PHASES, PROVEN, Sandbox, SUSPECTED,
  type Action, type Choices, type GameEvent, type Phase, type View } from '../game/sandbox.ts'
import { nodeOf, projectScene, type SceneView } from '../game/engine.ts'
import { loadData } from './data.ts'
import { drawDiagram } from './debug-graph.ts'

if (!import.meta.env.DEV) throw new Error('Песочница доступна только в режиме разработки')

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, ...children: (string | Node)[]) => {
  const node = document.createElement(tag)
  node.append(...children)
  return node
}
const line = (...children: (string | Node)[]) => {
  const row = el('div', ...children)
  row.className = 'line'
  return row
}
const button = (id: string, text: string, click: () => void) => {
  const node = el('button', text)
  if (id) node.id = id
  node.onclick = click
  return node
}
const select = (id: string, items: string[]) => {
  const node = el('select')
  node.id = id
  items.forEach((item, i) => node.add(new Option(item, String(i))))
  return node
}
function table(headers: string[], rows: (string | Node)[][]) {
  const t = el('table', el('thead', el('tr', ...headers.map(h => el('th', h)))))
  t.append(el('tbody', ...rows.map(r => el('tr', ...r.map(x => el('td', x))))))
  return t
}
const pct = (value: number) => (value * 100).toFixed(2).replace(/\.?0+$/, '') + '%'
const amount = (value: number) => (value / 1e8).toFixed(8).replace(/\.?0+$/, '') + ' TAZ'
const short = (id: string) => id.length > 21 ? id.slice(0, 11) + '…' + id.slice(-6) : id
const scenario = byId<HTMLDialogElement>('scenario')
const transfer = byId<HTMLDialogElement>('transfer')
const jump = byId<HTMLSelectElement>('jump')
const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('.tabs button'))
const phaseNames: Record<Phase, string> = {
  prologue: 'Пролог', 'hunt:target1': 'Цель 1', 'hunt:target2': 'Цель 2', 'hunt:target3': 'Цель 3',
  receive: 'Приём средств', dest: 'Канал вывода', hide: 'Скрытие', key: 'Ключ просмотра',
  account: 'Смена счёта', cash: 'Вывод средств', defense: 'Защита', court: 'Суд', end: 'Итог',
}
const groups: Partial<Record<Phase, string>> = {
  prologue: 'Вступление', 'hunt:target1': 'Охота', dest: 'Следствие', key: 'Ключ и вывод', defense: 'Суд и итог',
}
function note(text: string) {
  const dialog = document.querySelector('dialog[open]')
  const notice = byId('messages')
  if (dialog) dialog.append(notice)
  else byId('app').before(notice)
  byId('notice').textContent = text
}
function inspect(section: string) {
  for (const tab of tabs) {
    const id = tab.getAttribute('aria-controls')!
    tab.setAttribute('aria-pressed', String(id === section))
    byId(id).hidden = id !== section
  }
}
for (const tab of tabs) tab.onclick = () => inspect(tab.getAttribute('aria-controls')!)
for (const dialog of [scenario, transfer]) {
  dialog.querySelector('button')!.onclick = () => dialog.close()
  dialog.onclose = () => { if (dialog.contains(byId('messages'))) note('') }
}
const example = byId<HTMLTextAreaElement>('example')
const scene = byId<HTMLSelectElement>('scene')
const reveal = byId<HTMLInputElement>('reveal')
const filter = byId<HTMLInputElement>('filter')
const decisions = Object.keys(DECISIONS) as (keyof Choices)[]
const routes = complete({})
const labels: Record<keyof Choices, string> = {
  receive: 'Адрес приёма', dest: 'Канал вывода', hide: 'Скрытие', key: 'Ключ', account: 'Счёт', cash: 'Темп вывода',
}
const missing = { account: 'Нужны скрытие и полный ключ', cash: 'При открытом переводе вывод уже выполнен' }
let sandbox: Sandbox
let path: [string, string][] = []
let currentScene: Choices & { dispute?: string } = {}

function configure(phase: Phase, wanted: Choices & { dispute?: string } = {}) {
  scene.value = phase
  const panel = byId('choices')
  panel.replaceChildren()
  let possible = routes.filter(route => !decisions.some(id => phase === id && !route[id]))
  const selected: Choices = {}
  for (const id of decisions) {
    if (PHASES.indexOf(id) >= PHASES.indexOf(phase)) continue
    const field = el('select')
    field.id = 'choice-' + id
    for (const [value, text] of Object.entries(DECISIONS[id].options)) {
      const option = new Option(value, value)
      option.title = text
      option.disabled = !possible.some(route => route[id] === value)
      field.add(option)
    }
    const chosen = possible.find(route => route[id] === wanted[id])?.[id] ?? possible[0]?.[id]
    if (chosen === undefined) {
      if (id === 'account' || id === 'cash') panel.append(el('small', labels[id] + ' пропущен. ' + missing[id]))
      continue
    }
    field.value = chosen
    Object.assign(selected, { [id]: chosen })
    possible = possible.filter(route => route[id] === chosen)
    field.onchange = () => {
      configure(phase, { ...selected, [id]: field.value })
      byId(field.id).focus()
    }
    panel.append(el('label', labels[id], field, el('small', field.selectedOptions[0].title)))
  }
  if (phase === 'court' || phase === 'end') {
    const dispute = el('select')
    dispute.id = 'choice-dispute'
    dispute.add(new Option('Молчание', ''))
    for (const outcome of ['ok', 'weak', 'caught']) dispute.add(new Option(outcome, outcome))
    dispute.value = wanted.dispute ?? ''
    panel.append(el('label', 'Исход возражения', dispute))
  }
  if (phase === 'account') panel.append(el('small', missing.account))
  if (phase === 'cash') panel.append(el('small', missing.cash))
}

function query() {
  const params = new URLSearchParams({ scene: scene.value })
  document.querySelectorAll<HTMLSelectElement>('#choices select').forEach(field => { if (field.value) params.set(field.id.slice(7), field.value) })
  return params
}

function loadScene(params: URLSearchParams) {
  try {
    sandbox.scene(params)
  } catch (error) {
    note(error instanceof Error ? error.message : 'Не удалось открыть сцену')
    return
  }
  scenario.close()
  inspect('log')
  render()
  byId('scene-name').scrollIntoView({ block: 'nearest' })
  history.replaceState(null, '', location.pathname + (params.size ? '?' + params : ''))
}

function act(action: Action, revision: number) {
  try {
    const result = sandbox.dispatch(action, revision)
    if (!result.accepted) {
      note(result.reason === 'stale' ? 'Кадр уже изменился. Повторите действие.' : result.message ?? 'Действие недоступно.')
      return
    }
    render()
    byId('phase').focus({ preventScroll: true })
  } catch {
    note('Сбой вычисления хода. Проверьте последнюю позицию в истории.')
  }
}

function actions(v: SceneView, revision: number, disputeId: (index: number) => string, selected = 0) {
  const panel = byId('actions')
  panel.replaceChildren()
  const send = (a: Action) => act(a, revision)
  const { hunt, decision } = v
  if (v.preview) panel.append(el('div', el('h3', 'Зал суда'), el('p', 'Две независимые закрытые операции')))
  if (v.phase === 'hunt:target3') panel.append(el('p', 'У цели нет открытых платежей.'))
  if (v.verdict) {
    const { years, money } = v.verdict
    panel.append(el('h3', (v.phase === 'defense' ? 'Запрос обвинения' : 'Приговор') + ' · ' + years + ' г. · ' + amount(money.kept)))
  }
  if (v.pact) panel.append(el('p', 'Обещание · ' + v.pact.target + ' · ' + v.pact.status))
  if (v.canContinue) panel.append(button('continue', 'Продолжить  →', () => send({ type: 'continue' })))
  if (decision) panel.append(el('h3', decision.question), line(...decision.options.map(o =>
    button('choose-' + o.id, o.text, () => send({ type: 'choose', option: o.id })))))
  if (hunt) {
    const { addresses, transactions } = hunt.labels
    const seen = Object.keys(addresses)
    const name = (id: string) => addresses[id] + ' · ' + short(id)
    const closed = seen.filter(a => !hunt.opened.includes(a))
    const open = select('address', closed.map(name))
    const a = select('left', seen.map(name))
    const b = select('right', seen.map(name))
    b.selectedIndex = 1
    const who = select('payee', hunt.payees.map(p => name(p.address) + ' · ' + p.count + ' пл.'))
    const sum = select('amount', hunt.amounts.map(amount))
    const day = select('day', hunt.days)
    if (closed.length) panel.append(line(el('label', 'Видимый адрес', open),
      button('open', 'Открыть', () => send({ type: 'open', address: closed[open.selectedIndex] }))))
    panel.append(line(el('label', 'Первый адрес', a), el('label', 'Второй адрес', b),
      button('link', 'Связать', () => send({ type: 'link', a: seen[a.selectedIndex], b: seen[b.selectedIndex] }))),
      line(el('label', 'От чьего имени', who), el('label', 'Сумма', sum), el('label', 'Дата UTC', day)),
      button('attack', 'Отправить письмо · осталось ' + hunt.triesLeft, () => send({
        type: 'attack', as: hunt.payees[who.selectedIndex].address, amount: hunt.amounts[sum.selectedIndex], day: hunt.days[day.selectedIndex],
      })))
    if (hunt.pattern) panel.append(button('pattern', 'Отправить по образцу · ' + name(hunt.pattern.as) + ' · ' + amount(hunt.pattern.amount),
      () => send({ type: 'pattern' })))
    panel.append(button('delegate', 'Передать дело Дамиру', () => send({ type: 'delegate' })))
    if (hunt.offer) panel.append(button('pact', 'Пообещать показать поступления', () => send({ type: 'pact' })))
    for (const miss of hunt.tried) panel.append(el('small', 'Уже отправлено · ' + [name(miss.as), amount(miss.amount), miss.day, miss.reason].join(' · ')))
    panel.append(el('details', el('summary', 'Открытые операции · ' + hunt.txs.length), ...hunt.txs.map(t =>
      el('p', transactions[t.txid] + ' · ' + new Date(t.at * 1000).toISOString().slice(0, 10) + ' · ' + t.from.map(name).join(' + ') + ' → ' +
        t.to.map(o => name(o.address) + ' ' + amount(o.value)).join(', ')))))
  }
  if (v.phase === 'defense') {
    const dispute = select('dispute', v.disputes.map(d =>
      (d.index + 1) + '. ' + d.text + (d.pair ? ' · ' + d.pair.map(short).join(' ↔ ') : '')))
    const pick = () => v.disputes[dispute.selectedIndex]
    const details = el('small')
    const preview = () => {
      const { text, pair } = pick()
      details.textContent = text
      details.title = pair?.join(' ↔ ') ?? ''
      path = pair ? [pair] : []
    }
    dispute.onchange = () => {
      byId('comparison').replaceChildren()
      preview()
      drawGraph(v)
    }
    if (v.disputes.length) {
      dispute.selectedIndex = selected
      panel.append(el('label', 'Улика', dispute), details, line(
        button('compare', 'Сравнить защиты', () => compare(disputeId(pick().index))),
        button('challenge', 'Возразить', () => send({ type: 'dispute', id: disputeId(pick().index) }))))
      preview()
    }
    const silence = button('silent', 'Промолчать', () => send({ type: 'dispute', id: null }))
    const controls = panel.querySelector('.line') ?? panel
    controls.append(silence)
  }
  if (v.phase === 'end') panel.append(el('p', 'Партия завершена. Выберите предыдущий ход или начните заново.'))
}

function compare(id: string) {
  const { silent, challenged } = sandbox.compare(id)
  const outcome = (label: string, v: View) => {
    const { years, money, caught, charges } = v.verdict!
    const node = el('div', el('h3', label), el('strong', years + ' г. · ' + amount(money.kept)),
      ...charges.map(c => el('p', c.name + ' · ' + pct(c.confidence) + ' · ' + c.status)),
      el('p', caught ? 'Ложь против ключа +' + DISPUTE.caughtYears + ' г.' : 'Без надбавки'))
    node.className = 'outcome'
    return node
  }
  const pair = el('div', outcome('Молчание', silent), outcome('Возражение', challenged))
  pair.className = 'pair'
  const delta = challenged.verdict!.years - silent.verdict!.years
  byId('comparison').replaceChildren(pair, el('small', 'Изменение срока ' + (delta > 0 ? '+' : '') + delta + ' г. · Исходная защита сохранена'))
}

function describe(e: GameEvent): string {
  switch (e.type) {
    case 'open': return 'Открыт адрес на доске'
    case 'phase': return 'Фаза → ' + e.phase
    case 'pact': return 'Обещание · ' + e.target + ' · ' + e.status
    case 'delegate': return 'Передано сообщнику · ' + e.target
    case 'attack': return 'Письмо · ' + e.target + ' · ' + e.result
    case 'link': return e.proven ? 'Общий вход подтверждён' : 'В открытых операциях общего входа пока нет'
    case 'out-of-tries': return 'Попытки исчерпаны · ' + e.target
    case 'chose': return e.decision + ' → ' + e.option
    case 'dispute': return 'Возражение · ' + e.result
    case 'trust': return 'Доверие ' + e.from + ' → ' + e.to
    case 'time': return 'Число выводов ' + e.from + ' → ' + e.to
    case 'progress': return (['linked', 'traced', 'named'] as const).filter(k => e.to[k] !== e.from[k])
      .map(k => k + ' ' + pct(e.from[k]) + ' → ' + pct(e.to[k])).join(' · ')
  }
}

function drawVerdict(v: SceneView) {
  const out = byId('verdict')
  const verdict = v.verdict
  if (!verdict) {
    out.replaceChildren(el('p', 'Обвинение появится в фазе защиты.'))
    return
  }
  const { charges, money, years, caught, ending } = verdict
  out.replaceChildren(el('strong', (v.phase === 'defense' ? 'Обвинение просит ' : 'Срок ') + years + ' г. · ' + ending),
    table(['Эпизод', 'Оценка', 'Статус', 'Вклад', 'Путь'], charges.map(c => [
      c.name, pct(c.confidence), c.status, (c.status === 'proven' ? CHARGES[c.id].years : 0) + ' г.',
      c.edges.length ? button('', 'Показать', () => {
        path = c.edges
        filter.value = ''
        drawGraph(v)
        inspect('facts')
        byId('path').scrollIntoView({ block: 'center' })
      }) : '—',
    ])),
    el('p', 'За ложь против ключа +' + (caught ? DISPUTE.caughtYears : 0) + ' г.'),
    el('p', 'Похищено ' + amount(money.stolen) + ' · Выведено ' + amount(money.out) +
      ' · Остаток ' + amount(money.kept) + (money.found ? ' · Средства обнаружены' : '')))
  const baseline = v.yearsWithoutDispute
  if (baseline === null) return
  out.append(el('p', 'Без возражения при тех же письмах и решениях — ' + baseline + ' г.'))
  if (!v.lessons.length) out.append(el('p', 'С этими письмами другие решения не сократили бы этот срок.'))
  for (const lesson of v.lessons) out.append(el('p', lesson.decisions.map(d => d.id + '=' + d.chosen).join(' + ') +
    ' · при другом выборе без возражения срок мог сократиться до ' + (baseline - lesson.yearsSaved) + ' г.'))
}

function drawGraph(v: SceneView) {
  const g = v.graph
  byId('board-title').textContent = v.preview ? 'Операции пролога' : 'Граф операций'
  byId('legend').hidden = !!v.preview
  byId('node-count').textContent = String(g.nodes.length)
  byId('link-count').textContent = String(g.links.length)
  byId('counts').textContent = g.nodes.length + ' узл. · ' + g.payments.length + ' пер. · ' + g.links.length + ' связ.'
  drawDiagram(byId('diagram'), v, path, id => {
    inspect('facts')
    filter.value = id
    drawRecords(v)
    filter.focus()
  })
  drawRecords(v)
}

function drawRecords(v: SceneView) {
  const g = v.graph
  const labels = new Map(Object.entries(v.hunt?.labels.transactions ?? {}))
  if (v.hunt) for (const node of g.nodes) {
    if (node.kind === 'address') labels.set(node.id, v.hunt.labels.addresses[node.address])
  }
  const onPath = new Set(path.flat())
  const search = filter.value.trim().toLowerCase()
  const byLabel = v.hunt && /^[at]\d+$/.test(search)
  const visible = (...values: string[]) => values.some(value =>
    byLabel ? labels.get(value)?.toLowerCase() === search : value.toLowerCase().includes(search))
  const node = (id: string) => {
    const label = labels.get(id)
    const tag = el('code', label ? label + ' · ' + short(id) : short(id))
    tag.title = id
    if (onPath.has(id)) tag.className = 'active'
    return tag
  }
  byId('path').textContent = path.length ? 'Путь · ' + path.map(pair => pair.map(short).join(' → ')).join(' · ') : ''
  const nodes = g.nodes.filter(n => visible(n.id, n.kind))
  const inputs = new Map(v.hunt?.txs.map(tx => [tx.txid, tx.from.map(nodeOf)]))
  const payments = g.payments.filter(p => visible(p.from, p.to, p.txid, p.source, ...(inputs.get(p.txid) ?? [])))
  function source(txid: string, kind: string) {
    const ids = inputs.get(txid)
    const row = line(kind, node(txid))
    if (ids && ids.length > 1) row.append(el('small', 'Входы ' + ids.map(id => labels.get(id)).join(' + ')))
    return row
  }
  const links = g.links.filter(l => visible(l.a, l.b, ...l.reasons.map(r => r.text + ' ' + r.rule)))
  const blocks = [
    el('details', el('summary', 'Узлы · ' + nodes.length), ...nodes.map(n => line(labels.has(n.id) ? '' : el('code', String(g.nodes.indexOf(n) + 1).padStart(2, '0')), node(n.id), el('small',
      n.kind === 'sealed' ? (n.opened ? 'Раскрыто' : 'Закрыто') : n.kind)))),
    el('details', el('summary', 'Переводы · ' + payments.length),
      table(['Направление', 'Сумма', 'Источник'], payments.map(p => [line(node(p.from), '→', node(p.to)),
        amount(p.value), source(p.txid, p.source)]))),
    el('details', el('summary', 'Связи · ' + links.length), table(['Узлы', 'Оценка', 'Источник и вес'], links.map(l => [
      line(node(l.a), '↔', node(l.b)), pct(l.confidence),
      el('div', ...l.reasons.map(r => el('p', r.text + ' · ' + r.rule + ' · ' + pct(r.weight) + (r.disputed ? ' · оспорено' : '')))),
    ]))),
  ]
  blocks[links.length ? 2 : payments.length ? 1 : 0].open = true
  if (search) blocks.forEach(block => { block.open = true })
  byId('graph').replaceChildren(...blocks)
}

function drawViews(current: SceneView, previous?: SceneView) {
  const format = (v?: SceneView) => v ? JSON.stringify(v, (key, value) =>
    key === 'memo' ? undefined : value, 2) : 'Начало партии'
  byId('before').textContent = format(previous)
  byId('after').textContent = format(current)
  const changes = byId('diff')
  changes.replaceChildren()
  if (!previous) return
  const keys = (Object.keys(current) as (keyof SceneView)[]).filter(key => JSON.stringify(previous[key]) !== JSON.stringify(current[key]))
  changes.append(el('div', keys.length ? 'Изменились поля · ' + keys.join(', ') : 'View не изменился'))
  function facts(v: SceneView) {
    const graph = v.graph
    return new Map([
      ...graph.nodes.map(n => [n.id, n] as const),
      ...graph.links.map(l => [l.a + ' ↔ ' + l.b, l] as const),
      ...graph.payments.map(p => [p.txid + ' · ' + p.from + ' → ' + p.to, p] as const),
      ...v.disputes.map(d => ['Улика №' + (d.index + 1), d] as const),
      ...(v.verdict?.charges ?? []).map(c => [c.id, c] as const),
    ].map(([id, value]) => [id, JSON.stringify(value)]))
  }
  const a = facts(previous)
  const b = facts(current)
  const diff = [...new Set([...a.keys(), ...b.keys()])].filter(id => a.get(id) !== b.get(id))
  if (diff.length) changes.append(el('details', el('summary', 'Изменения по ID · ' + diff.length),
    ...diff.map(id => el('p', (!a.has(id) ? '+ ' : !b.has(id) ? '− ' : '↻ ') + id))))
}

async function checksum(v: View, revision: number) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(v)))
  if (sandbox.current().revision === revision) {
    const text = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('')
    byId('digest').textContent = 'View ' + text.slice(0, 16)
    byId('digest').title = text
  }
}

function render() {
  const { view: v, revision } = sandbox.current()
  const steps = sandbox.entries
  const { index } = sandbox
  const { events } = steps[index]
  note('')
  reveal.disabled = !v.revealed
  reveal.checked = false
  byId('comparison').replaceChildren()
  byId('digest').textContent = ''
  void checksum(v, revision)
  byId('phase').textContent = v.phase
  byId('scene-name').textContent = phaseNames[v.phase]
  jump.value = v.phase
  for (const entry of Array.from(byId('routes').querySelectorAll('button'))) {
    entry.setAttribute('aria-current', String(entry.value === v.phase))
  }
  const court = byId('charges')
  if (!v.verdict && !court.hidden) inspect('log')
  byId('app').querySelector<HTMLButtonElement>('[aria-controls=charges]')!.hidden = !v.verdict
  currentScene = {}
  for (const step of steps.slice(0, index + 1)) for (const event of step.events) {
    if (event.type === 'chose') Object.assign(currentScene, { [event.decision]: event.option })
    if (event.type === 'dispute') currentScene.dispute = event.result
  }
  byId('revision').textContent = 'rev ' + revision
  const observer = { player: 'Игрок', investigator: 'Следствие', court: 'Суд' }[v.observer]
  byId('status').replaceChildren('Наблюдатель · ' + observer, el('span', 'Ход ' + index))
  byId('status').title = [v.phase, v.observer, 'recorded'].join(' · ')
  byId('position').textContent = index + ' / ' + (steps.length - 1)
  byId<HTMLButtonElement>('back').disabled = index === 0
  byId<HTMLButtonElement>('forward').disabled = index === steps.length - 1
  byId('history').replaceChildren(...steps.map((step, i) => {
    const go = button('', '', () => seek(i))
    go.append(el('code', String(i).padStart(2, '0')), el('span', phaseNames[step.view.phase]), el('small', step.action ?? 'старт'))
    go.setAttribute('aria-current', String(i === index))
    return el('li', go)
  }))
  const current = byId('history').querySelector<HTMLButtonElement>('[aria-current=true]')!
  byId('history').scrollTop = current.offsetTop - byId('history').offsetTop - 85
  const metrics = { 'Доверие': v.trust, 'Выводы': v.time ?? '—', 'Узлы': v.graph.nodes.length, 'Связи': v.graph.links.length,
    'Эпизоды': v.progress ? pct(v.progress.linked) : '—', 'Деньги': v.progress ? pct(v.progress.traced) : '—',
    'Личность': v.progress ? pct(v.progress.named) : '—' }
  byId('metrics').replaceChildren(...Object.entries(metrics).map(([label, value]) => {
    const reading = el('strong', String(value))
    const m = el('div', el('span', label), reading)
    if (label === 'Доверие') {
      const meter = el('progress')
      meter.max = 100
      meter.value = v.trust
      meter.setAttribute('aria-label', label)
      m.append(meter)
    }
    if (label === 'Узлы' || label === 'Связи') reading.id = label === 'Узлы' ? 'node-count' : 'link-count'
    m.className = 'metric'
    return m
  }))
  byId('access').textContent = v.revealed ? 'Доступно сравнение публичного и раскрытого графа.' :
    v.verdict ? 'Ключ не передан. Показаны только открытые сведения и показания.' : 'Раскрытие недоступно до защиты.'
  byId('events').replaceChildren(...(events.length ? events.map(e => line(el('code', e.type), describe(e))) :
    [line(el('code', 'start'), 'Начало истории')]))
  const project = (selected?: number) => {
    const frame = projectScene(v, reveal.checked)
    const previous = steps[index - 1]?.view
    path = []
    filter.value = ''
    actions(frame, revision, i => v.disputes[i].id, selected)
    drawViews(frame, previous && projectScene(previous, reveal.checked))
    drawVerdict(frame)
    drawGraph(frame)
    filter.oninput = () => drawRecords(frame)
  }
  project()
  reveal.onchange = () => project(document.querySelector<HTMLSelectElement>('#dispute')?.selectedIndex)
}

function seek(index: number) {
  sandbox.seek(index)
  render()
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    note('Скопировано')
  } catch {
    scenario.close()
    if (!transfer.open) transfer.showModal()
    example.value = text
    example.select()
    note('Доступ к буферу закрыт. Скопируйте выделенный текст.')
  }
}

async function start() {
  byId('retry').hidden = true
  let linkCheck: Sandbox
  try {
    const data = await loadData()
    linkCheck = new Sandbox(data)
    sandbox = new Sandbox(data)
    byId('build').textContent = import.meta.env.VITE_GAME_COMMIT + ' · данные ' + data.dataset.slice(0, 10)
  } catch {
    byId('status').textContent = 'Данные не загружены'
    note('Не удалось загрузить игровые данные. Проверьте доступ к файлам.')
    byId('retry').hidden = false
    return
  }
  byId('app').hidden = false
  byId('thresholds').textContent = 'Подозрение от ' + pct(SUSPECTED) + ' · доказано от ' + pct(PROVEN)
  byId<HTMLButtonElement>('exchange').disabled = false
  byId('total').textContent = String(PHASES.length)
  PHASES.forEach((phase, index) => {
    const number = String(index + 1).padStart(2, '0')
    scene.add(new Option(phaseNames[phase] + ' · ' + phase, phase))
    jump.add(new Option(number + '   ' + phaseNames[phase], phase))
    const group = groups[phase]
    if (group) byId('routes').append(el('h3', group))
    const route = button('', '', () => loadScene(new URLSearchParams({ scene: phase })))
    route.value = phase
    route.title = phase + ' · Открыть с исходными решениями'
    route.append(el('code', number), phaseNames[phase])
    byId('routes').append(route)
  })
  jump.onchange = () => loadScene(new URLSearchParams({ scene: jump.value }))
  byId('settings').onclick = () => {
    note('')
    configure(sandbox.current().view.phase, currentScene)
    scenario.showModal()
  }
  byId('exchange').onclick = () => {
    note('')
    transfer.showModal()
  }
  scene.onchange = () => configure(PHASES[scene.selectedIndex])
  byId('go').onclick = () => loadScene(query())
  const share = () => {
    if (!scenario.open) configure(sandbox.current().view.phase, currentScene)
    const params = query()
    try {
      linkCheck.scene(params)
      void copy(location.origin + location.pathname + '?' + params)
    } catch {
      note('До сцены нельзя дойти с выбранными параметрами.')
    }
  }
  byId('share').onclick = share
  byId('scenario-link').onclick = share
  byId('reset').onclick = () => loadScene(new URLSearchParams())
  byId('back').onclick = () => seek(sandbox.index - 1)
  byId('forward').onclick = () => seek(sandbox.index + 1)
  byId('export').onclick = () => {
    example.value = sandbox.export()
    note('История экспортирована')
  }
  byId('copy').onclick = () => void copy(sandbox.export())
  byId('import').onclick = () => {
    const result = sandbox.restore(example.value)
    if (result === 'ok') {
      transfer.close()
      history.replaceState(null, '', location.pathname)
      render()
      note('История восстановлена')
    } else note({ version: 'Другая версия правил', dataset: 'Другой набор данных', 'invalid-save': 'Недопустимая история ходов' }[result])
  }
  render()
  if (location.search) loadScene(new URLSearchParams(location.search))
}

byId('retry').onclick = () => void start()
void start()
