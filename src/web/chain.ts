import { empty, place, review, slips, start } from './chain-model.ts'
import { chainText } from './chain-text.ts'
import { icon, node } from './elements.ts'
import type { Language } from './i18n.ts'
import './chain.css'

export function paymentChain(language: Language, proceed: () => void) {
  const t = chainText[language]
  const intro = node('div', 'chain-caption', t.subtitle)
  const board = node('div', 'chain-board')
  const message = node('div', 'chain-note')
  message.setAttribute('role', 'status')
  const grid = node('div', 'chain-slots')
  const list = node('div', 'chain-list')
  const exit = node('button', 'chain-exit', t.skip)
  const reset = node('button', 'chain-reset', t.retry)
  const check = node('button', 'chain-check', t.check)
  const result = node('div', 'chain-result', node('h3', '', t.done))
  result.tabIndex = -1
  for (const [title, detail] of t.finding) result.append(node('b', '', title), node('div', '', detail))
  const file = node('section', 'chain', intro, board, result, node('div', 'chain-foot', reset, check, exit))

  let layout = empty
  let active = 0
  function stamp(slip: typeof slips[number]) {
    return 'from' in slip ? slip.from + ' → ' + slip.to : slip.time
  }

  function receipt(slip: typeof slips[number]) {
    const time = node('time', '', slip.time)
    if (!('from' in slip)) return [time, node('span', 'chain-locked', icon('turn-locked'), t.closed)]
    const value = (slip.milliTAZ / 1000).toFixed(3)
    return [time, node('strong', '', stamp(slip)),
      node('span', '', (language === 'ru' ? value.replace('.', ',') : value) + ' TAZ')]
  }

  const slots = t.slots.map((name, index) => {
    const button = node('button', '', name, node('b', '', ''))
    button.onclick = () => {
      active = index
      render()
    }
    return button
  })
  grid.append(...slots)
  const rows = slips.map((slip, index) => {
    const row = node('button', 'chain-slip', ...receipt(slip), node('i', '', ''))
    row.onclick = () => {
      if (active < 0 || (layout[active] === null && layout.includes(index))) {
        active = layout.indexOf(index)
      } else if (layout[active] !== index) {
        layout = place(layout, active, index)
        active = layout.indexOf(null)
      }
      render()
    }
    return row
  })
  list.append(...rows)
  board.append(node('div', 'chain-slip chain-start', ...receipt(start), node('i', '', t.origin)), grid, message, list)

  function render() {
    for (const [i, button] of slots.entries()) {
      const index = layout[i]
      button.setAttribute('aria-pressed', String(i === active))
      button.querySelector('b')!.textContent = index === null ? '···' : stamp(slips[index])
    }
    for (const [i, row] of rows.entries()) {
      const slot = layout.indexOf(i)
      row.querySelector('i')!.textContent = t.slots[slot] ?? '+'
      row.setAttribute('aria-pressed', String(slot >= 0))
    }
    check.disabled = layout.includes(null)
    message.textContent = active < 0 ? t.ready : t.prompts[active] + (check.disabled ? '' : ' ' + t.fix)
  }

  check.onclick = () => {
    const problem = review(layout)
    if (problem) {
      active = problem.slot
      render()
      const reason = problem.reason
      if (reason !== 'missing') {
        const hint = reason === 'gap' || reason === 'coincidence' ? t[reason](problem.address) : t[reason]
        message.textContent = hint + ' ' + t.fix
      }
      slots[active].focus()
      return
    }
    result.hidden = false
    board.hidden = check.hidden = true
    exit.textContent = t.next
    result.scrollTop = 0
    result.focus()
  }
  reset.onclick = () => {
    layout = empty
    active = 0
    result.hidden = true
    board.hidden = check.hidden = false
    exit.textContent = t.skip
    render()
    board.scrollTop = 0
    slots[0].focus()
  }
  exit.onclick = proceed
  result.hidden = true
  render()
  return file
}
