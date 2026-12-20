import type { Action, BoardTx, SceneView, Victim } from '../../game/engine.ts'
import { icon, node } from '../elements.ts'
import type { Language } from '../i18n.ts'
import { money } from './letter.ts'
import { receipts } from './receipts.ts'
import { candidates, inspectPayment, theory } from './theory.ts'
import { deskText } from './desk-text.ts'

type Hunt = NonNullable<SceneView['hunt']>
type Draft =
  | { target: 'target1'; stack: ReturnType<typeof receipts> }
  | { target: 'target2'; suspect: string | null; txid: string | null; fresh: string[] }

export function startDesk(target: Victim, hunt: Hunt): Draft {
  return target === 'target1'
    ? { target, stack: receipts(hunt) }
    : { target, suspect: null, txid: null, fresh: [] }
}

type Controls = {
  review: () => void
  evidence: () => void
  matchPair: (picks: readonly string[]) => void
  send: (action: Action) => void
}

function button(key: string, id: string, press: () => void, ...items: (string | Node)[]) {
  const el = node('button', '', ...items)
  el.dataset[key] = id
  el.onclick = () => { if (el.isConnected) press() }
  return el
}

function note(copy: string) {
  const line = node('p', 'desk-note', copy)
  line.setAttribute('role', 'status')
  return line
}

export function showDesk(page: HTMLElement, hunt: Hunt, draft: Draft, language: Language, controls: Controls) {
  const t = deskText[language]
  const { addresses, transactions } = hunt.labels
  const day = new Intl.DateTimeFormat(language === 'ru' ? 'ru-RU' : 'en-GB', {
    day: 'numeric', month: 'short', timeZone: 'UTC',
  })
  const date = (tx: BoardTx) => day.format(tx.at * 1000)
  const serial = (tx: BoardTx) => transactions[tx.txid]
  const inputs = (tx: BoardTx) => tx.from.map(a => addresses[a]).join(' + ')
  const body = node('div', 'desk-work')
  const review = () => button('review', '', controls.review, t.review, icon('mail'))
  page.append(body)

  function slips(stack: ReturnType<typeof receipts>) {
    const { kind, picks } = stack.state
    const rail = node('div', 'slip-rail')
    const sheet = node('div', 'tracing')
    const result = note(t[kind])
    result.dataset.fit = kind
    for (const tx of hunt.txs) {
      const id = serial(tx)
      const pinned = picks.includes(tx.txid)
      const pick = button('slip', id, () => {
        stack.pick(tx.txid)
        if (!pinned) controls.evidence()
        slips(stack)
        body.querySelector<HTMLElement>('[data-slip="' + id + '"]')?.focus({ preventScroll: true })
        if (!pinned && stack.state.kind === 'pair') controls.matchPair(stack.state.picks)
      }, node('b', '', id), node('time', '', date(tx)))
      pick.setAttribute('aria-pressed', String(pinned))
      rail.append(pick)
    }
    sheet.append(node('div', 'receipt-line captions', node('span', ''), node('span', '', t.day), node('span', '', t.payee), node('span', '', t.sum)))
    for (let i = 0; i < 3; i++) {
      const tx = hunt.txs.find(x => x.txid === picks[i])
      if (!tx) {
        const space = node('div', 'receipt-line vacancy', node('b', '', String(i + 1).padStart(2, '0')), node('time', '', '···'), node('span', '', '···'), '···')
        space.setAttribute('aria-hidden', 'true')
        sheet.append(space)
        continue
      }
      const out = tx.to[0]
      const mark = kind === 'mismatch' || (i === picks.length - 1 && kind === 'miss') ? ' differs' : ''
      sheet.append(node('div', 'receipt-line stamp' + mark,
        node('b', '', serial(tx)), node('time', '', date(tx)), node('strong', '', addresses[out.address]), money(out.value, language)))
    }
    const clear = button('clearSlips', '', () => {
      stack.reset()
      slips(stack)
      body.querySelector<HTMLElement>('[data-slip]')?.focus()
    }, t.reset)
    clear.disabled = !picks.length
    const tools = node('div', 'slip-tools', t.unpin, clear)
    body.replaceChildren(rail, sheet, result, kind === 'solved' ? review() : tools)
  }

  function trail(work: Extract<Draft, { target: 'target2' }>, focus?: string) {
    const guess = work.suspect ? theory(hunt, work.suspect) : null
    const picked = work.txid ? inspectPayment(hunt, work.txid) : null
    const header = node('div', 'theory-top', node('span', '', guess ? t[guess.kind] : t.origin))
    const options = node('div', 'suspects')
    for (const address of candidates(hunt)) {
      const view = theory(hunt, address)
      if (!view) continue
      const label = addresses[address]
      const amounts = view.payments.map(tx => tx.to.find(out => out.address === address)!.value)
      const summary = !guess && new Set(amounts).size === 1
        ? amounts.length + ' × ' + money(amounts[0], language)
        : view.payments.map(serial).join(' · ')
      const el = button('suspect', label, () => {
        if (hunt.pattern) work.txid = null
        work.suspect = address
        trail(work, '[data-suspect="' + label + '"]')
      }, node('b', '', label), node('span', '', summary))
      el.setAttribute('aria-pressed', String(guess?.address === address))
      if (view.kind === 'excluded') el.classList.add('excluded')
      options.append(el)
    }
    const rail = node('div', 'trace-nav', header, options)
    const detail = node('div', 'trace-detail')
    body.replaceChildren(rail, detail)
    if (!guess) {
      detail.append(note(t.pose), node('small', 'desk-free', t.attempts))
    } else {
      header.dataset.verdict = guess.kind
      const evidence = node('div', 'evidence-tabs')
      for (const tx of hunt.txs) {
        const id = serial(tx)
        const fresh = work.fresh.includes(tx.txid)
        const tab = button('trace', id, () => {
          if (tx.txid !== work.txid) controls.evidence()
          work.txid = tx.txid
          work.fresh = work.fresh.filter(item => item !== tx.txid)
          trail(work, '[data-trace="' + id + '"]')
        }, node('b', '', id), node('small', '', inputs(tx)))
        tab.setAttribute('aria-pressed', String(tx.txid === work.txid))
        if (fresh) {
          tab.dataset.fresh = ''
          tab.setAttribute('aria-label', [id, inputs(tx), t.fresh].join(', '))
        }
        evidence.append(tab)
      }
      const pending = hunt.txs.filter(tx => inspectPayment(hunt, tx.txid)?.link)
      const seek = !picked?.link && pending.some(tx => work.fresh.includes(tx.txid))
      if (work.fresh.length && !hunt.pattern) {
        const ids = work.fresh.map(id => transactions[id]).join(', ')
        rail.append(node('p', 'new-traces', (seek ? t.find : t.opened) + ' · ' + ids))
      }
      rail.append(evidence)
      if (guess.kind === 'excluded') {
        const basis = guess.chain.map(tx => serial(tx) + ' · ' + inputs(tx))
        detail.append(node('div', 'trail-basis', ...basis.map(line => node('span', '', line))), note(t.refuted))
      }
      if (hunt.pattern) {
        if (guess.kind === 'supported') {
          const proof = node('div', 'order-proof')
          for (const id of hunt.pattern.txids) {
            proof.append(node('div', '', node('b', '', transactions[id]), addresses[guess.address],
              node('span', '', money(hunt.pattern.amount, language))))
          }
          detail.append(proof, note(t.pattern), review())
        } else {
          detail.append(note(t.another))
        }
      }
      if (!picked) {
        if (!hunt.pattern && !seek) detail.append(note(hunt.linked.length ? pending.length ? t.more : t.missing : t.hint))
      } else {
        const { payment, link, open } = picked
        const out = payment.to[0]
        const info = node('div', 'trace-ticket',
          node('div', 'trace-meta', serial(payment) + ' · ' + date(payment), node('b', '', money(out.value, language))),
          node('div', 'trace-flow', node('strong', '', inputs(payment)), icon('arrow'), node('strong', '', addresses[out.address])))
        detail.append(info)
        if (link) {
          detail.append(note(t.two), button('bind', serial(payment), () => controls.send(link), t.confirm, icon('link')))
        } else if (!hunt.pattern) {
          const further = open.find(a => payment.from.includes(a.address))
          const finding = payment.from.length === 2 ? t.linked : t.one
          const next = further ? t.follow(addresses[further.address]) : pending.length ? t.more : t.missing
          detail.append(note(seek ? finding : finding + ' ' + next))
        }
        const follow = node('div', 'trace-opens')
        for (const action of open) {
          const address = addresses[action.address]
          const role = payment.from.includes(action.address) ? t.input : t.output
          follow.append(button('unfold', address, () => controls.send(action), role + ' ' + address, icon('go')))
        }
        if (!hunt.pattern && open.length) detail.append(follow)
      }
    }
    if (focus) body.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true })
  }

  if (draft.target === 'target1') slips(draft.stack)
  else trail(draft)
}
