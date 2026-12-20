import type { Action, BoardTx, SceneView } from '../../game/engine.ts'
import { icon, node } from '../elements.ts'
import { showDesk, type startDesk } from './desk.ts'
import { deskText } from './desk-text.ts'
import { leadFor } from './lead.ts'
import { date, letter, money } from './letter.ts'
import { intro, type Language } from '../i18n.ts'
import { huntText } from './text.ts'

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

export function closeBook() {
  if (!dialog.open) return
  const returnFocus = dialog.dataset.mode === 'replay' && origin?.isConnected ? origin : null
  dialog.close()
  page.replaceChildren()
  const target = document.getElementById('stage')!.hidden ?
    document.querySelector<HTMLElement>('#moment [data-turning-menu]') ?? document.getElementById('new-game')! :
    origin?.isConnected && !origin.hidden ? origin : investigate
  const focus = returnFocus ?? target
  focus.focus({ preventScroll: true })
  origin = null
}

export function sheet(language: Language, mode: string, label: string, title: string, previous?: () => void) {
  const text = huntText[language]
  document.getElementById('close')!.setAttribute('aria-label', text.resume)
  const heading = node('h2', '', title)
  heading.id = 'heading'
  heading.tabIndex = -1
  page.replaceChildren(heading)
  dialog.classList.remove('proved')
  dialog.dataset.mode = mode
  document.getElementById('label')!.textContent = label
  back.querySelector('span')!.textContent = mode === 'call' ? text.toCall : text.toPayments
  delete back.dataset.journal
  delete back.dataset.desk
  back.hidden = !previous
  back.onclick = previous ?? null
  if (!dialog.open) {
    origin = document.activeElement?.closest<HTMLElement>(mode === 'replay' ? 'button' : '#story button') ?? investigate
    dialog.showModal()
  }
  heading.focus({ preventScroll: true })
  page.scrollTop = 0
  return page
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

export function confirmRestart(reset: () => void, language: Language = 'ru') {
  const text = huntText[language]
  sheet(language, 'menu', intro[language].title, text.restartQuestion)
  const restart = button('restart', 'primary', () => {
    if (!dialog.open || !page.contains(restart)) return
    closeBook()
    reset()
  }, text.restart)
  page.append(node('p', 'lead', text.replaceSave), option('cancel', text.keep, closeBook), restart)
}

export function showMenu(language: Language, reset: () => void, reopen: () => void) {
  const text = huntText[language]
  sheet(language, 'menu', text.act, intro[language].title)
  const still = document.body.classList.contains('still')
  const motion = option('motion', reduced.matches ? text.systemMotion :
    still ? text.motionOn : text.motionOff, () => {
    document.body.classList.toggle('still')
    reopen()
  })
  motion.disabled = reduced.matches
  page.append(node('div', 'options', option('resume', text.resume, closeBook),
    option('art', text.hide, toggleArt), motion, option('reset', text.restart, () => confirmRestart(reset, language))),
    node('p', 'note', intro[language].source))
  return page
}

type Hunt = NonNullable<SceneView['hunt']>
type Pair = [string, string]
export type HuntUpdate = { pair: Pair; proven: boolean } | { opened: string; added: number }

/** Обработчики замыкают снимок и его ревизию. Ни одно действие не меняет доску самостоятельно. */
export function showHunt(hunt: Hunt, graph: SceneView['graph'], draft: ReturnType<typeof startDesk>,
  send: (action: Action) => void, openMenu: () => void, evidenceOpened: () => void, language: Language, matchPair: (picks: readonly string[]) => void, result?: HuntUpdate) {
  const text = huntText[language]
  const calendar = new Intl.DateTimeFormat(language === 'ru' ? 'ru-RU' : 'en-GB', {
    month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  })
  const longDay = (tx: BoardTx) => calendar.format(tx.at * 1000).replace(/\s*г\.$/, '')
  const first = draft.target === 'target1'
  const copy = deskText[language]
  const role = first ? 'marat' : 'timur'
  const person = text[role]
  const { addresses, transactions } = hunt.labels
  const label = (address: string) => addresses[address]
  const base = label(hunt.opened[0])
  const id = new Map(graph.nodes.flatMap(n => n.kind === 'address' ? [[n.address, n.id] as const] : []))
  const evidence = (a: string, b: string) => graph.links.find(l =>
    (l.a === id.get(a) && l.b === id.get(b)) || (l.b === id.get(a) && l.a === id.get(b)))
  const shared = (a: string, b: string) => hunt.txs.find(tx => tx.from.includes(a) && tx.from.includes(b))

  document.title = intro[language].title + ' · ' + person.name
  document.body.dataset.state = hunt.linked.length ? 'timurLinked' : role
  document.getElementById('portrait-marat')!.hidden = !first
  document.getElementById('portrait-timur')!.hidden = first
  document.getElementById('hero')!.textContent = person.name
  document.getElementById('job')!.textContent = person.job
  const lead = leadFor(hunt)
  const task = document.getElementById('task')!
  task.textContent = person.task
  if (!first && lead?.type === 'pattern') task.textContent = text.recipientFound
  else if (lead?.type === 'open') task.textContent = text.openTask(label(lead.address))
  else if (lead?.type === 'link' && hunt.linked.length) task.textContent = text.linkTask(transactions[lead.payment.txid])
  document.getElementById('stage')!.setAttribute('aria-label', intro[language].title)
  menuButton.title = text.menu
  menuButton.setAttribute('aria-label', text.menu)
  document.getElementById('call-label')!.textContent = text.call
  investigate.querySelector('.verb')!.textContent = first ? copy.stack : copy.trace
  document.getElementById('finding-label')!.textContent = text.linked
  restore.textContent = text.back
  restore.setAttribute('aria-label', text.restore)
  menuButton.onclick = openMenu
  investigate.onclick = desk
  document.getElementById('call')!.onclick = call
  finding.hidden = !hunt.linked.length
  finding.onclick = () => showPair(...hunt.linked[hunt.linked.length - 1])

  function guideButton() {
    const next = lead?.type === 'pattern' ? text.pattern
      : lead?.type === 'open' ? text.inspect(label(lead.address))
      : lead?.type === 'link' && hunt.linked.length ? text.checkTx(transactions[lead.payment.txid]) : ''
    return option('guide', next ? text.guide + ' · ' + next : text.guide, guide)
  }

  function desk() {
    document.getElementById('feedback')!.hidden = true
    sheet(language, first ? 'receipts' : 'theory', person.name + '  /  ' + base, first ? copy.marat : copy.timur, journal)
    back.dataset.journal = ''
    back.querySelector('span')!.textContent = copy.journal
    showDesk(page, hunt, draft, language, { evidence: evidenceOpened, matchPair, send, review: () => review(desk) })
  }

  function review(previous: () => void) {
    if (!hunt.pattern) return
    const { as, amount, txids } = hunt.pattern
    sheet(language, 'pattern', person.name, text.pattern, previous)
    if (previous === desk) back.querySelector('span')!.textContent = first ? copy.stack : copy.trace
    page.append(row(text.payments, txids.map(id => transactions[id]).join(', ')),
      row(text.sendAs, label(as)), row(text.amount, money(amount, language)),
      row(text.sendDate, text.invoiceDay), node('p', 'note', text.emailEvidence),
      button('pattern', 'primary', () => send({ type: 'pattern' }), text.sendPattern, icon('mail')))
  }

  function guide() {
    sheet(language, 'guide', person.name, text.guide, journal)
    if (lead?.type === 'pattern') {
      const { as, amount, txids } = lead.pattern
      const matches = txids.map(id => transactions[id]).join(', ')
      page.append(node('p', 'lead', text.match(matches, label(as), money(amount, language))),
        node('p', '', text.recurring),
        button('lead', 'primary', () => review(journal), text.reviewEmail, icon('arrow')))
    } else if (lead?.type === 'link') {
      const tx = lead.payment
      page.append(node('p', 'lead', text.spent(transactions[tx.txid], tx.from.map(label).join(text.and))),
        node('p', '', text.checkInputs),
        button('lead', 'primary', () => payment(tx), text.reviewTx(transactions[tx.txid]), icon('arrow')))
    } else if (lead?.type === 'open') {
      const a = label(lead.address)
      page.append(node('p', 'lead', text.unseen(a)),
        node('p', '', text.findMore),
        button('lead', 'primary', () => address(lead.address), text.goTo(a), icon('arrow')))
    } else page.append(node('p', 'lead', text.noPattern))
    page.append(option('delegate', text.delegate, delegate))
  }

  function call() {
    sheet(language, 'call', text.conversation(person.name), text.onPhone)
    const choices = node('div', 'options')
    if (hunt.offer) choices.append(option('negotiate', text.negotiate, negotiate))
    page.append(node('p', 'lead', hunt.offer
      ? text.offer
      : text.promised),
      choices)
    choices.append(option('unconditional', text.withoutPromise, () => handoff(true)),
      option('leave', text.leave, closeBook))
  }

  function negotiate() {
    const offer = hunt.offer
    if (!offer) return
    sheet(language, 'call', person.name, text.pactQuestion, call)
    page.append(node('p', 'lead', text.terms),
      node('h3', '', text.showIncome),
      node('p', '', text.kept(offer.kept)),
      node('h3', '', text.breakPromise),
      node('p', '', text.broken(Math.abs(offer.broken), Math.round(offer.penalty * 100))),
      node('p', 'note', text.testify + (hunt.tried.length ? ' ' + text.earlierEmails : '')),
      button('pact', 'primary', () => send({ type: 'pact' }), text.promise, icon('arrow')))
  }

  function delegate() { handoff(false) }

  function handoff(inCall: boolean) {
    sheet(language, inCall ? 'call' : 'delegate', person.name, text.handoffQuestion, inCall ? call : journal)
    page.append(node('p', 'lead', text.handoffEffect),
      node('p', '', hunt.tried.length ? text.pastEmails : text.noEmails),
      node('p', 'note', text.consequence(Math.round(hunt.delegationWeight * 100))),
      button('handoff', 'primary', () => send({ type: 'delegate' }), text.handoff, icon('arrow')))
  }

  function journal() {
    document.getElementById('feedback')!.hidden = true
    sheet(language, 'journal', person.name + '  /  ' + base, text.payments, desk)
    back.dataset.desk = ''
    back.querySelector('span')!.textContent = first ? copy.stack : copy.trace
    if (result && 'opened' in result) {
      const change = result.added ? text.newTransactions(result.added) : text.noNew
      const notice = node('p', 'lead', text.opened(label(result.opened)) + ' ' + change)
      notice.dataset.opened = label(result.opened)
      notice.setAttribute('role', 'status')
      page.append(notice)
    }
    const receipts = node('div', 'receipts')
    for (const t of hunt.txs) for (const out of t.to) {
      const serial = transactions[t.txid]
      const flow = t.from.map(label).join(' + ') + ' → ' + label(out.address)
      const receipt = button('tx', 'receipt', () => payment(t), node('span', 'serial', serial),
        node('span', 'when', longDay(t)), node('span', 'transfer', flow), node('strong', '', money(out.value, language)), icon('go'))
      receipt.dataset.tx = serial
      receipt.setAttribute('aria-label', [serial, longDay(t), flow, money(out.value, language)].join(', '))
      receipts.append(receipt)
    }
    page.append(node('div', 'routes', guideButton(), option('delegate', text.delegate, delegate)), receipts)
    for (const [a, b] of hunt.linked) {
      const link = evidence(a, b)
      if (link) page.append(button('fact', 'discovery', () => showPair(a, b), icon('link'),
        text.link(label(a), label(b), Math.round(link.confidence * 100)), icon('go')))
    }
    page.append(node('div', 'paper-tools',
      button('compare', '', () => compare([]), icon('link'), text.compare),
      button('payees', '', payees, icon('recipient'), text.payees),
      button('dossier', '', dossier, icon('folder'), text.dossier),
      button('letter', '', () => {
        sheet(language, 'letter', person.name, text.email, journal)
        letter(page, hunt, pitch => send({ type: 'attack', ...pitch }), language)
        const help = guideButton()
        help.classList.add('draft-help')
        page.querySelector('form')!.before(help)
      }, icon('mail'), text.compose)))
  }

  function addressButton(a: string, css: string, ...items: (Node | string)[]) {
    const el = button('address', css, () => address(a), ...items)
    el.dataset.address = label(a)
    return el
  }

  function address(a: string) {
    evidenceOpened()
    sheet(language, 'address', person.name, text.address(label(a)), journal)
    page.append(node('p', 'lead', (a === hunt.opened[0] ? text.initial + '. ' : '') + text.publicActivity))
    for (const tx of hunt.txs) if (tx.from.includes(a) || tx.to.some(o => o.address === a)) {
      const el = button('tx', 'address-row', () => payment(tx), transactions[tx.txid], node('span', '', longDay(tx)), icon('go'))
      el.dataset.tx = transactions[tx.txid]
      page.append(el)
    }
    for (const pair of hunt.linked) if (pair.includes(a)) {
      page.append(option('fact', text.basis(pair.map(label).join(text.and)), () => showPair(...pair)))
    }
    if (!hunt.opened.includes(a)) page.append(button('open', 'primary', () => send({ type: 'open', address: a }),
      text.open(label(a)), icon('arrow')))
    page.append(option('select', text.compare, () => compare([a])))
  }

  function payees() {
    sheet(language, 'payees', person.name, text.payees, journal)
    for (const p of hunt.payees) {
      const word = text.paymentWord(p.count)
      page.append(addressButton(p.address, 'payee', node('b', '', label(p.address)),
        node('span', '', p.count + ' ' + word), node('strong', '', money(p.total, language)), icon('go')))
    }
    page.append(node('p', 'note', text.totals))
  }

  function dossier() {
    evidenceOpened()
    sheet(language, 'dossier', text.dossier, person.name, journal)
    const photo = node('img', 'photo')
    photo.src = document.querySelector<HTMLImageElement>('#portrait-' + role)!.src
    photo.alt = person.name
    page.append(node('div', 'file', node('div', 'print', photo), node('div', '', node('h3', '', person.job),
      node('p', 'lead', person.intel), row(text.initial, base), row(text.payments, String(graph.payments.length)),
      row(text.links, String(graph.links.length)))), addressButton(hunt.opened[0], 'minor', text.inspectAddress(base), icon('go')))
  }

  function showPair(a: string, b: string, automatic = false) {
    const tx = shared(a, b)
    if (tx) payment(tx, automatic)
  }

  function payment(tx: BoardTx, automatic = false) {
    if (!automatic) evidenceOpened()
    const link = tx.from.length === 2 && evidence(tx.from[0], tx.from[1])
    sheet(language, link ? 'result' : 'payment', person.name + '  /  ' + longDay(tx), text.paymentTitle(transactions[tx.txid]), journal)
    const serialDate = new Date(tx.at * 1000).toISOString().slice(0, 10)
    const inputs = node('div', 'pins', ...tx.from.map(a => addressButton(a, '', label(a))))
    const outputs = node('div', 'pins', ...tx.to.map(o => addressButton(o.address, '', label(o.address))))
    const diagram = node('div', 'diagram', node('div', 'ends', node('small', '', text.inputs(tx.from.length)), inputs),
      node('div', 'path', node('small', '', text.payment), node('div', '', icon('arrow'))),
      node('div', 'ends', node('small', '', text.output), outputs))
    page.append(node('div', 'amount', node('span', 'value', money(tx.to[0].value, language)), node('time', '', date(serialDate, language))), diagram)
    if (link) {
      const thread = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      thread.classList.add('thread')
      thread.setAttribute('viewBox', '0 0 100 60')
      thread.setAttribute('preserveAspectRatio', 'none')
      const path = document.createElementNS(thread.namespaceURI, 'path')
      path.setAttribute('d', 'M40 0C38 18 43 42 40 60')
      thread.append(path)
      inputs.append(thread)
      const proof = node('div', 'proof', node('h3', '', text.linked),
        node('p', '', link.reasons.map(r => r.rule === 'common-input' ? text.reason : r.text).join('. ') + '.'),
        node('p', 'weight', text.confidence + ' ', node('strong', '', Math.round(link.confidence * 100) + (language === 'ru' ? ' %' : '%'))))
      proof.setAttribute('role', 'status')
      page.append(proof, node('div', 'proof-actions', guideButton(), option('return', text.resume, closeBook)))
    } else {
      page.append(node('p', 'note', text.outputAmount))
      if (tx.from.length === 2) page.append(button('confirm', 'primary',
        () => send({ type: 'link', a: tx.from[0], b: tx.from[1] }), text.confirm, icon('link')))
      else page.append(option('compare', text.compare, () => compare([])))
    }
  }

  function compare(selected: string[], message = '') {
    sheet(language, 'compare', person.name, text.compare, journal)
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
        text.proof : text.check, icon('link'))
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
    page.append(node('p', 'lead', text.pickTwo), picks, output, check, guideButton())
  }

  if (result && dialog.open && dialog.dataset.mode === 'theory') desk()
  else if (result && 'opened' in result) journal()
  else if (result?.proven) {
    showPair(...result.pair, true)
    dialog.classList.add('proved')
  } else if (result) compare(result.pair, text.notYet)
}
