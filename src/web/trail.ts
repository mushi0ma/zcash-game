import type { GameEvent, SceneView } from '../game/engine.ts'
import { icon, node } from './elements.ts'
import { ledger, promiseNote } from './trial.ts'

type Decision = NonNullable<SceneView['decision']>
type Scores = NonNullable<SceneView['progress']>

export function chapterName(phase: SceneView['phase']) {
  switch (phase) {
    case 'dest': case 'hide': return 'Акт II  /  Охота на тебя'
    case 'key': case 'account': case 'cash': return 'Акт III  /  Ключ просмотра'
    case 'defense': case 'court': case 'end': return 'Акт IV  /  Суд'
    default: return 'Акт I  /  Охотник'
  }
}

const captions: Record<Decision['id'], string> = {
  receive: 'Второе письмо',
  dest: 'Теперь изучают вас',
  hide: 'След перевода',
  key: 'Дамир',
  account: 'Старый ключ',
  cash: 'До задержания',
}

const hints: Record<string, string> = {
  public: 'Следствие увидит весь путь денег.',
  together: 'Обе суммы попадут в одну закрытую операцию.',
  separate: 'Сопоставить суммы труднее, но это займёт время.',
  full: 'Дамир увидит историю счёта, включая исходящие платежи.',
  incoming: 'Дамир увидит поступления, но не дальнейший путь денег.',
  refuse: 'Дамир потеряет доверие к вам.',
  stay: 'Новые операции останутся видны Дамиру.',
  move: 'Дамир увидит, что прежний счёт опустел.',
  now: 'Совпадение сумм может выдать путь денег.',
  later: 'До задержания можно не успеть вывести всю сумму.',
}

function heading(text: string) {
  const title = node('h1', 'trail-title', text)
  title.tabIndex = -1
  return title
}

function investigation(frame: SceneView, scores: Scores, time: number, events: GameEvent[]) {
  const report = node('aside', 'aqyl', node('h2', '', 'AQYL', node('span', '', 'Ход расследования')))
  const delta = events.find(e => e.type === 'progress')
  function gauge(id: keyof Scores, label: string) {
    const value = Math.round(scores[id] * 100)
    const bar = node('span', 'aqyl-level')
    bar.style.width = value + '%'
    const line = node('div', 'aqyl-gauge', node('span', '', label), node('strong', '', value + '%'), node('div', 'aqyl-track', bar))
    line.dataset.progress = id
    if (delta && delta.from[id] !== scores[id]) line.classList.add('changed')
    report.append(line)
  }
  gauge('linked', 'Связь преступлений')
  gauge('traced', 'Движение денег')
  gauge('named', 'Личность')
  const count = node('strong', '', String(time))
  count.dataset.time = String(time)
  if (events.some(e => e.type === 'time')) count.classList.add('changed')
  const trust = node('strong', '', String(frame.trust) + ' / 100')
  if (events.some(e => e.type === 'trust')) trust.classList.add('changed')
  report.append(node('p', 'reserve', 'Выводов до задержания', count),
    node('p', 'reserve', 'Доверие Дамира', trust), ledger(frame))
  return report
}

export function trail(frame: SceneView, events: GameEvent[], choose: (option: string) => void) {
  const question = frame.decision
  if (!question) throw new Error('Для этой сцены нужен выбор.')
  const voice = node('section', 'trail-voice', node('p', 'trail-name', captions[question.id]))
  if (question.id === 'key') {
    voice.append(heading('«Хватит врать. Дай мне ключ просмотра. Я хочу видеть, что ты на самом деле сделал с деньгами.»'))
  } else {
    voice.append(heading(question.question))
  }
  if (frame.destination && question.id === 'hide') {
    const receipt = node('p', 'trail-line', frame.destination === 'drop'
      ? 'Вы договорились с дропом. Он заберёт 30 % от выведенной суммы.'
      : 'Вы выбрали биржу. Счёт зарегистрирован на ваше имя.')
    receipt.dataset.destination = frame.destination
    voice.append(receipt)
  }
  if (frame.pact && (question.id === 'key' || frame.pact.status !== 'pending')) voice.append(promiseNote(frame.pact))
  if (frame.account) voice.append(node('p', 'trail-line', frame.account === 'move'
    ? 'Вы перешли на новый счёт. Ключ Дамира открывает только прежний.'
    : 'Вы остались на прежнем счёте. Дамир видит его операции.'))
  const options = node('div', 'trail-options')
  options.setAttribute('role', 'group')
  options.setAttribute('aria-label', question.question)
  for (const { id, text, cost } of question.options) {
    const line = node('span', '', text)
    if (hints[id]) line.append(node('small', '', hints[id]))
    if (cost) {
      const changes = []
      if (cost.trust !== frame.trust) changes.push('Доверие ' + frame.trust + ' → ' + cost.trust)
      if (cost.time !== frame.time) changes.push('Выводы ' + frame.time + ' → ' + cost.time)
      if (changes.length) line.append(node('small', 'choice-cost', changes.join(' · ')))
    }
    const pick = node('button', 'trail-pick', line, icon('arrow'))
    pick.dataset.choice = id
    pick.onclick = () => choose(id)
    options.append(pick)
  }
  voice.append(options)
  const scene = node('article', 'trail', voice)
  if (frame.progress && frame.time !== null) scene.append(investigation(frame, frame.progress, frame.time, events))
  return scene
}
