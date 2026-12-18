import type { Action, BoardTx, SceneView } from '../../game/engine.ts'
import { icon, node } from '../elements.ts'
import { leadFor } from './lead.ts'
import { date, letter, money } from './letter.ts'

const names = {
  marat: { name: 'Марат', job: 'Владелец мебельного цеха', intel: 'Один открытый адрес.',
    task: 'Найдите три платежа на одну сумму одному получателю. По ним можно отправить письмо.' },
  timur: { name: 'Тимур', job: 'Продавец электроники', intel: 'Несколько открытых адресов.',
    task: 'У Тимура несколько кошельков. Найдите платёж с двумя входами и сопоставьте их.' },
}

const dialog = document.querySelector('dialog')!
const page = document.getElementById('page')!
const investigate = document.getElementById('investigate')!
const finding = document.getElementById('finding')!
const back = document.getElementById('back')!
const story = document.getElementById('story')!
const restore = document.getElementById('restore')!
const menuButton = document.getElementById('menu')!
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let origin: HTMLElement | null = null

function button(key: string, css: string, run: () => void, ...items: (string | Node)[]) {
  const el = node('button', css, ...items)
  el.dataset[key] = ''
  el.onclick = run
  return el
}

const option = (key: string, title: string, run: () => void) => button(key, 'minor', run, title, icon('go'))
const row = (key: string, value: string) => node('div', 'field', node('span', '', key), node('strong', '', value))
const calendar = new Intl.DateTimeFormat('ru-RU', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
const longDay = (tx: BoardTx) => calendar.format(tx.at * 1000).replace(/\s*г\.$/, '')

export function closeBook() {
  if (!dialog.open) return
  dialog.close()
  page.replaceChildren()
  const target = document.getElementById('stage')!.hidden ?
    document.querySelector<HTMLElement>('#moment [data-turning-menu]') ?? document.getElementById('new-game')! :
    origin?.isConnected && !origin.hidden ? origin : investigate
  target.focus({ preventScroll: true })
  origin = null
}

function sheet(mode: string, label: string, title: string, previous?: () => void) {
  const heading = node('h2', '', title)
  heading.id = 'heading'
  heading.tabIndex = -1
  page.replaceChildren(heading)
  dialog.classList.remove('proved')
  dialog.dataset.mode = mode
  document.getElementById('label')!.textContent = label
  back.querySelector('span')!.textContent = mode === 'call' ? 'К разговору' : 'К платежам'
  back.hidden = !previous
  back.onclick = previous ?? null
  if (!dialog.open) {
    origin = document.activeElement?.closest<HTMLElement>('#story button') ?? investigate
    dialog.showModal()
  }
  heading.focus({ preventScroll: true })
  page.scrollTop = 0
}

dialog.oncancel = event => { event.preventDefault(); closeBook() }
dialog.onclick = event => { if (event.target === dialog) closeBook() }
document.getElementById('close')!.onclick = closeBook

function toggleArt() {
  closeBook()
  story.hidden = !story.hidden
  restore.hidden = !story.hidden
  document.body.classList.toggle('clean', story.hidden)
  const focus = story.hidden ? restore : investigate
  focus.focus({ preventScroll: true })
}
restore.onclick = toggleArt
document.addEventListener('keydown', event => {
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || dialog.open || document.getElementById('stage')!.hidden) return
  if (event.code === 'KeyH' || (event.key === 'Escape' && story.hidden)) {
    event.preventDefault()
    toggleArt()
  } else if (event.key === 'Escape') {
    event.preventDefault()
    menuButton.click()
  }
})

export function confirmRestart(reset: () => void) {
  sheet('menu', 'Первая охота', 'Начать заново?')
  page.append(node('p', 'lead', 'Текущая партия в этом браузере будет заменена.'),
    option('cancel', 'Оставить партию', closeBook),
    button('restart', 'primary', () => { closeBook(); reset() }, 'Начать заново'))
}

function menu(reset: () => void) {
  sheet('menu', 'Акт I', 'Первая охота')
  const still = document.body.classList.contains('still')
  const motion = option('motion', reduced.matches ? 'Движение отключено системой' :
    still ? 'Включить движение' : 'Остановить движение', () => {
    document.body.classList.toggle('still')
    menu(reset)
  })
  motion.disabled = reduced.matches
  page.append(node('div', 'options', option('resume', 'Вернуться к сцене', closeBook),
    option('art', 'Скрыть текст', toggleArt), motion, option('reset', 'Начать заново', () => confirmRestart(reset))),
    node('p', 'note', 'Сохранённая расшифровка · тестовая сеть'))
}

type Hunt = NonNullable<SceneView['hunt']>
type Pair = [string, string]
export type HuntUpdate = { pair: Pair; proven: boolean } | { opened: string; added: number }

/** Обработчики замыкают снимок и его ревизию. Ни одно действие не меняет доску самостоятельно. */
export function showHunt(hunt: Hunt, graph: SceneView['graph'], target: 'target1' | 'target2',
  send: (action: Action) => void, reset: () => void, result?: HuntUpdate) {
  const first = target === 'target1'
  const role = first ? 'marat' : 'timur'
  const person = names[role]
  const { addresses, transactions } = hunt.labels
  const label = (address: string) => addresses[address]
  const base = label(hunt.opened[0])
  const id = new Map(graph.nodes.flatMap(n => n.kind === 'address' ? [[n.address, n.id] as const] : []))
  const evidence = (a: string, b: string) => graph.links.find(l =>
    (l.a === id.get(a) && l.b === id.get(b)) || (l.b === id.get(a) && l.a === id.get(b)))
  const shared = (a: string, b: string) => hunt.txs.find(tx => tx.from.includes(a) && tx.from.includes(b))

  document.title = 'Первая охота · ' + person.name
  document.body.dataset.state = hunt.linked.length ? 'timurLinked' : role
  document.getElementById('portrait-marat')!.hidden = !first
  document.getElementById('portrait-timur')!.hidden = first
  document.getElementById('hero')!.textContent = person.name
  document.getElementById('job')!.textContent = person.job
  const lead = leadFor(hunt)
  const task = document.getElementById('task')!
  task.textContent = person.task
  if (!first && lead?.type === 'pattern') task.textContent = 'Получатель установлен. В журнале можно проверить образец и отправить письмо.'
  else if (lead?.type === 'open') task.textContent = 'Откройте операции ' + label(lead.address) + '. За общим входом может скрываться ещё один кошелёк.'
  else if (lead?.type === 'link' && hunt.linked.length) task.textContent = 'Нашёлся ещё один общий вход. Сопоставьте адреса в платеже ' + transactions[lead.payment.txid] + '.'
  menuButton.onclick = () => menu(reset)
  investigate.onclick = journal
  document.getElementById('call')!.onclick = call
  finding.hidden = !hunt.linked.length
  finding.onclick = () => showPair(...hunt.linked[hunt.linked.length - 1])

  function guideButton() {
    const next = lead?.type === 'pattern' ? 'Письмо по образцу'
      : lead?.type === 'open' ? 'Изучить ' + label(lead.address)
      : lead?.type === 'link' && hunt.linked.length ? 'Проверить ' + transactions[lead.payment.txid] : ''
    return option('guide', next ? 'Как продолжить · ' + next : 'Как продолжить', guide)
  }

  function guide() {
    sheet('guide', person.name, 'Как продолжить', journal)
    if (lead?.type === 'pattern') {
      const { as, amount, txids } = lead.pattern
      const matches = txids.map(id => transactions[id]).join(', ')
      page.append(node('p', 'lead', 'Сверьте ' + matches + '. Каждый раз на ' + label(as) + ' ушло ' + money(amount) + '.'),
        node('p', '', 'Это повторяющийся платёж. Из интервалов нельзя узнать дату следующего счёта. Отправку можно назначить на день его выставления.'),
        button('lead', 'primary', () => {
          sheet('pattern', person.name, 'Письмо по образцу', journal)
          page.append(row('Платежи', matches), row('От чьего имени', label(as)), row('Сумма', money(amount)),
            row('Отправка', 'В день счёта'), node('p', 'note', 'Письмо останется в материалах дела.'),
            button('pattern', 'primary', () => send({ type: 'pattern' }), 'Отправить по образцу', icon('mail')))
        }, 'Проверить письмо', icon('arrow')))
    } else if (lead?.type === 'link') {
      const tx = lead.payment
      page.append(node('p', 'lead', 'В платеже ' + transactions[tx.txid] + ' деньги списаны сразу с ' + tx.from.map(label).join(' и ') + '.'),
        node('p', '', 'Сопоставьте входы. Если адреса принадлежат одному человеку, перевод между ними легко принять за оплату чужого счёта.'),
        button('lead', 'primary', () => payment(tx), 'Проверить платёж ' + transactions[tx.txid], icon('arrow')))
    } else if (lead?.type === 'open') {
      const a = label(lead.address)
      page.append(node('p', 'lead', 'Адрес ' + a + ' участвовал в общей трате. Вы ещё не смотрели его операции.'),
        node('p', '', 'Откройте историю этого кошелька и проверьте другие общие входы.'),
        button('lead', 'primary', () => address(lead.address), 'Перейти к ' + a, icon('arrow')))
    } else page.append(node('p', 'lead', 'В открытых платежах пока нет однозначного образца. Можно составить письмо вручную или передать дело.'))
    page.append(option('delegate', 'Передать дело Дамиру', delegate))
  }

  function call() {
    sheet('call', 'Разговор  /  ' + person.name, 'Дамир на связи')
    const choices = node('div', 'options')
    if (hunt.offer) choices.append(option('negotiate', 'Договориться об отчёте', negotiate))
    page.append(node('p', 'lead', hunt.offer
      ? 'Дамир готов сам добиться перевода. Можно дать ему слово, что позже вы покажете поступления. Такое условие он примет только один раз.'
      : 'Вы уже обещали показать поступления. Дамир готов взять и это дело, но теперь он будет знать больше.'),
      choices)
    choices.append(option('unconditional', 'Обойтись без обещаний', () => handoff(true)),
      option('leave', 'Вернуться к расследованию', closeBook))
  }

  function negotiate() {
    const offer = hunt.offer
    if (!offer) return
    sheet('call', person.name, 'Дать слово Дамиру?', call)
    page.append(node('p', 'lead', 'Дамир займётся переводом. Позже он попросит ключ просмотра. Решение останется за вами.'),
      node('h3', '', 'Показать поступления'),
      node('p', '', 'Достаточно ключа на входящие. За сдержанное слово ещё +' + offer.kept +
        ' к доверию. Вес показаний за это поручение не вырастет.'),
      node('h3', '', 'Нарушить обещание'),
      node('p', '', 'Отказ обойдётся ещё в ' + Math.abs(offer.broken) + ' баллов доверия. Вес показаний вырастет на ' +
        Math.round(offer.penalty * 100) + ' п. п.'),
      node('p', 'note', 'Дамир даст показания в любом случае.' + (hunt.tried.length ? ' Ваши прошлые письма останутся в деле.' : '')),
      button('pact', 'primary', () => send({ type: 'pact' }), 'Дать слово', icon('arrow')))
  }

  function delegate() { handoff(false) }

  function handoff(inCall: boolean) {
    sheet(inCall ? 'call' : 'delegate', person.name, 'Поручить Дамиру?', inCall ? call : journal)
    page.append(node('p', 'lead', 'Дамир сам добьётся перевода. Вы перейдёте к следующему решению без нового письма.'),
      node('p', '', hunt.tried.length ? 'Ваши прежние письма останутся у следствия.' : 'В этом эпизоде у следствия не будет вашей переписки.'),
      node('p', 'note', 'Дамир станет непосредственным участником. Вес его показаний против вас вырастет на ' +
        Math.round(hunt.delegationWeight * 100) + ' п. п. Это может повлиять на срок.'),
      button('handoff', 'primary', () => send({ type: 'delegate' }), 'Поручить Дамиру', icon('arrow')))
  }

  function journal() {
    document.getElementById('feedback')!.hidden = true
    sheet('journal', person.name + '  /  ' + base, 'Платежи')
    if (result && 'opened' in result) {
      const change = result.added ? 'Новых операций · ' + result.added : 'Новых операций нет.'
      const notice = node('p', 'lead', 'Адрес ' + label(result.opened) + ' открыт. ' + change)
      notice.dataset.opened = label(result.opened)
      notice.setAttribute('role', 'status')
      page.append(notice)
    }
    const receipts = node('div', 'receipts')
    for (const t of hunt.txs) for (const out of t.to) {
      const serial = transactions[t.txid]
      const flow = t.from.map(label).join(' + ') + ' → ' + label(out.address)
      const receipt = button('tx', 'receipt', () => payment(t), node('span', 'serial', serial),
        node('span', 'when', longDay(t)), node('span', 'transfer', flow), node('strong', '', money(out.value)), icon('go'))
      receipt.dataset.tx = serial
      receipt.setAttribute('aria-label', [serial, longDay(t), flow, money(out.value)].join(', '))
      receipts.append(receipt)
    }
    page.append(node('div', 'routes', guideButton(), option('delegate', 'Передать дело Дамиру', delegate)), receipts)
    for (const [a, b] of hunt.linked) {
      const link = evidence(a, b)
      if (link) page.append(button('fact', 'discovery', () => showPair(a, b), icon('link'),
        label(a) + ' и ' + label(b) + ' · вес версии ' + Math.round(link.confidence * 100) + ' %', icon('go')))
    }
    page.append(node('div', 'paper-tools',
      button('compare', '', () => compare([]), icon('link'), 'Сопоставить адреса'),
      button('payees', '', payees, icon('recipient'), 'Получатели'),
      button('dossier', '', dossier, icon('folder'), 'Досье'),
      button('letter', '', () => {
        sheet('letter', person.name, 'Письмо', journal)
        letter(page, hunt, pitch => send({ type: 'attack', ...pitch }))
        const help = guideButton()
        help.classList.add('draft-help')
        page.querySelector('form')!.before(help)
      }, icon('mail'), 'Составить письмо')))
  }

  function addressButton(a: string, css: string, ...items: (Node | string)[]) {
    const el = button('address', css, () => address(a), ...items)
    el.dataset.address = label(a)
    return el
  }

  function address(a: string) {
    sheet('address', person.name, 'Адрес ' + label(a), journal)
    page.append(node('p', 'lead', (a === hunt.opened[0] ? 'Исходный адрес. ' : '') + 'Участие в открытых операциях'))
    for (const tx of hunt.txs) if (tx.from.includes(a) || tx.to.some(o => o.address === a)) {
      const el = button('tx', 'address-row', () => payment(tx), transactions[tx.txid], node('span', '', longDay(tx)), icon('go'))
      el.dataset.tx = transactions[tx.txid]
      page.append(el)
    }
    for (const pair of hunt.linked) if (pair.includes(a)) {
      page.append(option('fact', 'Основание связи ' + pair.map(label).join(' и '), () => showPair(...pair)))
    }
    if (!hunt.opened.includes(a)) page.append(button('open', 'primary', () => send({ type: 'open', address: a }),
      'Открыть операции ' + label(a), icon('arrow')))
    page.append(option('select', 'Сопоставить адреса', () => compare([a])))
  }

  function payees() {
    sheet('payees', person.name, 'Получатели', journal)
    for (const p of hunt.payees) {
      const word = p.count === 1 ? 'платёж' : p.count < 5 ? 'платежа' : 'платежей'
      page.append(addressButton(p.address, 'payee', node('b', '', label(p.address)),
        node('span', '', p.count + ' ' + word), node('strong', '', money(p.total)), icon('go')))
    }
    page.append(node('p', 'note', 'Для каждого адреса показана сумма открытых платежей.'))
  }

  function dossier() {
    sheet('dossier', 'Досье', person.name, journal)
    const photo = node('img', 'photo')
    photo.src = document.querySelector<HTMLImageElement>('#portrait-' + role)!.src
    photo.alt = person.name
    page.append(node('div', 'file', node('div', 'print', photo), node('div', '', node('h3', '', person.job),
      node('p', 'lead', person.intel), row('Исходный адрес', base), row('Платежи', String(graph.payments.length)),
      row('Связи', String(graph.links.length)))), addressButton(hunt.opened[0], 'minor', 'Изучить адрес ' + base, icon('go')))
  }

  function showPair(a: string, b: string) {
    const tx = shared(a, b)
    if (tx) payment(tx)
  }

  function payment(tx: BoardTx) {
    const link = tx.from.length === 2 && evidence(tx.from[0], tx.from[1])
    sheet(link ? 'result' : 'payment', person.name + '  /  ' + longDay(tx), 'Платёж ' + transactions[tx.txid], journal)
    const serialDate = new Date(tx.at * 1000).toISOString().slice(0, 10)
    const inputs = node('div', 'pins', ...tx.from.map(a => addressButton(a, '', label(a))))
    const outputs = node('div', 'pins', ...tx.to.map(o => addressButton(o.address, '', label(o.address))))
    const diagram = node('div', 'diagram', node('div', 'ends', node('small', '', 'Входы · ' + tx.from.length), inputs),
      node('div', 'path', node('small', '', 'Платёж'), node('div', '', icon('arrow'))),
      node('div', 'ends', node('small', '', 'Выход'), outputs))
    page.append(node('div', 'amount', node('span', 'value', money(tx.to[0].value)), node('time', '', date(serialDate))), diagram)
    if (link) {
      const thread = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      thread.classList.add('thread')
      thread.setAttribute('viewBox', '0 0 100 60')
      thread.setAttribute('preserveAspectRatio', 'none')
      const path = document.createElementNS(thread.namespaceURI, 'path')
      path.setAttribute('d', 'M40 0C38 18 43 42 40 60')
      thread.append(path)
      inputs.append(thread)
      const proof = node('div', 'proof', node('h3', '', 'Общий вход подтверждён'),
        node('p', '', link.reasons.map(r => r.text).join('. ') + '.'),
        node('p', 'weight', 'Вес версии об общем владельце ', node('strong', '', Math.round(link.confidence * 100) + ' %')))
      proof.setAttribute('role', 'status')
      page.append(proof, node('div', 'proof-actions', guideButton(), option('return', 'Вернуться к сцене', closeBook)))
    } else {
      page.append(node('p', 'note', 'Сумма указана для выхода операции.'))
      if (tx.from.length === 2) page.append(button('confirm', 'primary',
        () => send({ type: 'link', a: tx.from[0], b: tx.from[1] }), 'Сопоставить входы', icon('link')))
      else page.append(option('compare', 'Сопоставить адреса', () => compare([])))
    }
  }

  function compare(selected: string[], message = '') {
    sheet('compare', person.name, 'Сопоставить адреса', journal)
    const picks = node('div', 'picks')
    const output = node('output', '', message)
    const check = button('check', 'primary', () => {
      const [a, b] = selected
      if (evidence(a, b)) showPair(a, b)
      else send({ type: 'link', a, b })
    })
    function update() {
      check.disabled = selected.length !== 2
      check.replaceChildren(!check.disabled && evidence(selected[0], selected[1]) ?
        'Посмотреть основание' : 'Проверить связь', icon('link'))
      for (const pick of choices) pick.el.setAttribute('aria-pressed', String(selected.includes(pick.a)))
    }
    const choices = Object.keys(addresses).map(a => {
      const el = button('pick', '', () => {
        const i = selected.indexOf(a)
        if (i >= 0) selected.splice(i, 1)
        else {
          if (selected.length === 2) selected.shift()
          selected.push(a)
        }
        output.textContent = ''
        update()
      }, label(a))
      el.dataset.pick = label(a)
      picks.append(el)
      return { el, a }
    })
    update()
    page.append(node('p', 'lead', 'Выберите два адреса для проверки общего входа.'), picks, output, check, guideButton())
  }

  if (result && 'opened' in result) journal()
  else if (result?.proven) {
    showPair(...result.pair)
    dialog.classList.add('proved')
  } else if (result) compare(result.pair, 'В открытых операциях общего входа пока нет')
}
