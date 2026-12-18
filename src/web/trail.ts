import type { GameEvent, GameState, SceneView } from '../game/engine.ts'
import { decisionLabels, type Language } from './i18n.ts'
import { turningText } from './turning-text.ts'
import { icon, node } from './elements.ts'
import { ledger, promiseNote } from './trial.ts'

type Decision = NonNullable<SceneView['decision']>
type Scores = NonNullable<SceneView['progress']>

type TrailPhase = Exclude<Decision['id'], 'receive' | 'dest'>
type TrailChoice = NonNullable<GameState['choices'][TrailPhase]>

export function chapterName(phase: SceneView['phase'], language: Language) {
  switch (phase) {
    case 'dest': case 'hide': return turningText[language].actII + '  /  ' + turningText[language].dest
    case 'key': case 'account': case 'cash': return language === 'en' ? 'Act III  /  The Viewing Key' : 'Акт III  /  Ключ просмотра'
    case 'defense': case 'court': case 'end': return language === 'en' ? 'Act IV  /  The Trial' : 'Акт IV  /  Суд'
    default: return language === 'en' ? 'Act I  /  The Hunter' : 'Акт I  /  Охотник'
  }
}

const ru = {
  captions: { hide: 'След перевода', key: 'Дамир', account: 'Старый ключ', cash: 'До задержания' } satisfies Record<TrailPhase, string>,
  key: '«Хватит врать. Дай мне ключ просмотра. Я хочу видеть, что ты на самом деле сделал с деньгами.»',
  drop: 'Вы договорились с дропом. Он заберёт 30 % от выведенной суммы.',
  exchange: 'Вы выбрали биржу. Счёт зарегистрирован на ваше имя.',
  move: 'Вы перешли на новый счёт. Ключ Дамира открывает только прежний.',
  stay: 'Вы остались на прежнем счёте. Дамир видит его операции.',
  investigation: 'Ход расследования',
  remaining: 'Выводов до задержания',
  trust: 'Доверие Дамира',
  trustCost: 'Доверие',
  timeCost: 'Выводы',
  hints: {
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
  } satisfies Record<TrailChoice, string>,
}

const en: typeof ru = {
  captions: { hide: 'The money trail', key: 'Damir', account: 'The old key', cash: 'Before the arrest' },
  key: '“Stop lying. Give me the viewing key. I want to see what you really did with the money.”',
  drop: 'You made a deal with the money mule. He’ll take 30% of what you withdraw.',
  exchange: 'You chose the exchange. The account is registered in your name.',
  move: 'You moved to a new account. Damir’s key only gives him access to the old one.',
  stay: 'You kept the old account. Damir can see its transactions.',
  investigation: 'Investigation progress',
  remaining: 'Withdrawals before arrest',
  trust: 'Damir’s trust',
  trustCost: 'Trust',
  timeCost: 'Withdrawals',
  hints: {
    public: 'Investigators will see the entire money trail.',
    together: 'Both amounts will go into a single shielded transaction.',
    separate: 'Matching the amounts will be harder, but this takes time.',
    full: 'Damir will see your account history, including outgoing payments.',
    incoming: 'Damir will see incoming payments, but not where the money goes next.',
    refuse: 'Damir will trust you less.',
    stay: 'Damir will still be able to see new transactions.',
    move: 'Damir will see that the old account is empty.',
    now: 'Matching amounts could reveal the money trail.',
    later: 'You might be arrested before you can withdraw it all.',
  },
}

const trailText = { ru, en }

function heading(text: string) {
  const title = node('h1', 'trail-title', text)
  title.tabIndex = -1
  return title
}

function investigation(frame: SceneView, scores: Scores, time: number, events: GameEvent[], language: Language) {
  const text = trailText[language]
  const report = node('aside', 'aqyl', node('h2', '', 'AQYL', node('span', '', text.investigation)))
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
  gauge('linked', turningText[language].linked)
  gauge('traced', turningText[language].traced)
  gauge('named', turningText[language].named)
  const count = node('strong', '', String(time))
  count.dataset.time = String(time)
  if (events.some(e => e.type === 'time')) count.classList.add('changed')
  const trust = node('strong', '', String(frame.trust) + ' / 100')
  if (events.some(e => e.type === 'trust')) trust.classList.add('changed')
  report.append(node('p', 'reserve', text.remaining, count),
    node('p', 'reserve', text.trust, trust), ledger(frame, language))
  return report
}

export function trail(frame: SceneView, events: GameEvent[], choose: (option: string) => void, language: Language) {
  const decision = frame.decision
  if (!decision || decision.id === 'receive' || decision.id === 'dest') throw new Error('Для этой сцены нужен выбор.')
  const text = trailText[language]
  const labels = decisionLabels(decision, language)
  const voice = node('section', 'trail-voice', node('p', 'trail-name', text.captions[decision.id]))
  voice.append(heading(decision.id === 'key' ? text.key : labels.question))
  if (frame.destination && decision.id === 'hide') {
    const receipt = node('p', 'trail-line', text[frame.destination])
    receipt.dataset.destination = frame.destination
    voice.append(receipt)
  }
  if (frame.pact && (decision.id === 'key' || frame.pact.status !== 'pending')) voice.append(promiseNote(frame.pact, language))
  if (frame.account) voice.append(node('p', 'trail-line', text[frame.account]))
  const options = node('div', 'trail-options')
  options.setAttribute('role', 'group')
  options.setAttribute('aria-label', labels.question)
  const hints: Readonly<Record<string, string>> = text.hints
  for (const option of decision.options) {
    const { id, cost } = option
    const line = node('span', '', labels.option(option))
    if (hints[id]) line.append(node('small', '', hints[id]))
    if (cost) {
      const changes = []
      if (cost.trust !== frame.trust) changes.push(text.trustCost + ' ' + frame.trust + ' → ' + cost.trust)
      if (cost.time !== frame.time) changes.push(text.timeCost + ' ' + frame.time + ' → ' + cost.time)
      if (changes.length) line.append(node('small', 'choice-cost', changes.join(' · ')))
    }
    const pick = node('button', 'trail-pick', line, icon('arrow'))
    pick.dataset.choice = id
    pick.onclick = () => choose(id)
    options.append(pick)
  }
  voice.append(options)
  const scene = node('article', 'trail', voice)
  if (frame.progress && frame.time !== null) scene.append(investigation(frame, frame.progress, frame.time, events, language))
  return scene
}
