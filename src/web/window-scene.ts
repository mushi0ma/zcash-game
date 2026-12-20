import type { SceneView } from '../game/engine.ts'
import { icon, node } from './elements.ts'
import { decisionLabels, type Language } from './i18n.ts'
import { turningText } from './turning-text.ts'
import type { Step, windowTurn } from './window-state.ts'

type Turn = ReturnType<typeof windowTurn>

const ru = {
  heading: 'Третья цель',
  notebook: 'Акт I · Записная книжка',
  report: 'Акт II · Следствие AQYL',
  question: 'Есть ли этот адрес в записях?',
  inspect: 'Сверить с адресом',
  return: 'К записям',
  next: 'Перейти к акту II',
  linked: 'Вы дали Марату и Тимуру один адрес. AQYL связала оба дела и ищет получателя.',
  separate: 'Вы дали Тимуру новый адрес. AQYL видит оба платежа, но пока не может связать дела.',
  reserve: 'Выводов до задержания',
  preview: 'Выберите вариант, чтобы узнать условия. Решение можно изменить.',
  cancel: 'Передумать',
  drop: 'Выбрать посредника',
  exchange: 'Выбрать биржу',
  via: 'Через посредника',
  mine: 'На свой счёт на бирже',
  hidden: 'Участники и сумма скрыты',
}
const en: typeof ru = {
  heading: 'Third target',
  notebook: 'Act I · Field notes',
  report: 'Act II · AQYL investigation',
  question: 'Does the address appear in either record?',
  inspect: 'Check the address',
  return: 'Back to the records',
  next: 'Continue to Act II',
  linked: 'You gave Marat and Timur the same address. AQYL linked the two cases. Now they’re looking for you.',
  separate: 'You gave Timur a new address. AQYL can see both payments but can’t link the cases yet.',
  reserve: 'Withdrawals before arrest',
  preview: 'Pick a route to see the risks. You can change your mind.',
  cancel: 'Reconsider',
  drop: 'Choose the intermediary',
  exchange: 'Choose the exchange',
  via: 'Through an intermediary',
  mine: 'To my exchange account',
  hidden: 'Parties and amount hidden',
}
const words = { ru, en }

function action(label: string, run: () => void) {
  const button = node('button', 'window-action', node('span', '', label), icon('arrow'))
  button.onclick = run
  return button
}

function title(caption: string, name: string) {
  const heading = node('h1', '', name)
  heading.tabIndex = -1
  heading.id = 'turning-title'
  return node('header', 'window-title', node('p', '', caption), heading)
}

export function windowScene(frame: SceneView, language: Language, turn: Turn) {
  const text = words[language]
  const common = turningText[language]
  const scene = node('section', 'window-scene')
  scene.setAttribute('aria-labelledby', 'turning-title')
  const page = node('div', 'window-page')
  const story = node('div', 'window-story')
  const actions = node('div', 'window-actions')
  page.append(story, actions)
  scene.append(page)

  function update(step: Step, focus: string) {
    const before = turn.draft
    turn.step(step)
    if (before === turn.draft || turn.draft.kind === 'done') return
    draw()
    page.querySelector<HTMLElement>(focus)?.focus()
  }

  function draw() {
    const draft = turn.draft
    if (draft.kind === 'target' && frame.phase === 'hunt:target3' && frame.target) {
      const address = frame.target.address
      const known = node('p', 'known', common.known, node('b', '', address.slice(0, 6) + '…' + address.slice(-4)))
      const records = node('ol', 'window-records')
      for (const entry of frame.graph.nodes) {
        if (entry.kind !== 'sealed' || entry.opened) continue
        const row = node('li', '', node('span', '', common.sealed), node('small', '', text.hidden))
        row.dataset.sealed = ''
        records.append(row)
      }
      const note = node('p', 'window-finding', draft.checked ? common.privacy : text.question)
      note.tabIndex = -1
      const check = action(draft.checked ? text.return : text.inspect, () => update({ type: 'inspect' }, '.window-finding'))
      check.dataset.inspect = ''
      check.setAttribute('aria-expanded', String(draft.checked))
      story.replaceChildren(title(text.notebook, text.heading), known, records)
      actions.replaceChildren(note, check)
      if (frame.canContinue) {
        const next = action(text.next, () => turn.step({ type: 'next' }))
        next.dataset.next = ''
        actions.append(next)
      }
      return
    }

    if (draft.kind !== 'dest' || frame.decision?.id !== 'dest' || !frame.progress || frame.time === null) {
      throw new Error('Для смены наблюдателя нужны доступные данные текущей сцены.')
    }
    const { channel } = draft
    const reserve = node('strong', '', String(frame.time))
    reserve.dataset.time = String(frame.time)
    const trace = node('p', 'window-finding', frame.progress.linked === 1 ? text.linked : text.separate)
    const { question } = decisionLabels(frame.decision, language)
    const options = node('div', 'window-options')
    options.setAttribute('role', 'group')
    options.setAttribute('aria-label', question)
    for (const { id } of frame.decision.options) {
      if (id !== 'drop' && id !== 'exchange') throw new Error('Неизвестный канал вывода.')
      const pick = action(id === 'drop' ? text.via : text.mine, () => update({ type: 'pick', channel: id }, '[data-cost]'))
      pick.dataset.choice = id
      pick.setAttribute('aria-pressed', String(channel === id))
      options.append(pick)
    }
    story.replaceChildren(title(text.report, common.dest), trace, node('p', 'window-reserve', text.reserve, reserve))
    const review = node('div', 'window-review')
    actions.replaceChildren(node('h2', 'window-question', question), options, review)
    if (channel !== null) {
      const cost = node('p', 'window-cost', channel === 'drop' ? common.dropHint : common.exchangeHint)
      cost.tabIndex = -1
      cost.dataset.cost = channel
      const confirm = action(text[channel], () => {
        if (turn.draft === draft) turn.step({ type: 'confirm' })
      })
      confirm.dataset.confirmDest = channel
      const cancel = node('button', 'window-cancel', text.cancel)
      cancel.dataset.cancelDest = ''
      cancel.onclick = () => update({ type: 'cancel' }, '[data-choice=' + channel + ']')
      review.append(cost, node('div', 'window-answer', confirm, cancel))
    } else {
      review.append(node('p', 'window-cost window-advice', text.preview))
    }
  }
  draw()
  return scene
}
