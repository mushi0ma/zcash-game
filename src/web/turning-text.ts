import type { GameState } from '../game/engine.ts'
import type { Language } from './i18n.ts'

type Question = 'receive' | 'dest'
type EnglishQuestion = { [K in Question]: {
  question: string
  options: Record<NonNullable<GameState['choices'][K]>, string>
} }

export const englishQuestions = {
  receive: {
    question: 'Where should the second victim send the money?',
    options: { same: 'Same address', fresh: 'New address' },
  },
  dest: {
    question: 'How will you cash out?',
    options: { drop: 'Use a money mule', exchange: 'Use my exchange account' },
  },
} satisfies EnglishQuestion

const ru = {
  receive: 'Приём средств',
  third: 'Цель 3',
  noPublic: 'У цели нет открытых платежей.',
  known: 'Известный адрес',
  sealed: 'Закрытая операция',
  next: 'Продолжить',
  dest: 'Охота на тебя',
  actII: 'Акт II',
  linked: 'Связь преступлений',
  traced: 'Движение денег',
  named: 'Личность',
  remaining: 'Доступно выводов',
  winter: 'Зимняя Астана',
  resume: 'К сцене',
  hide: 'Скрыть интерфейс',
  hint: 'Подсказка',
  caseFile: 'Дело',
  close: 'Закрыть',
  trust: (value: number) => `Доверие Дамира · ${value} из 100`,
  receiveHint: 'Выберите, куда принять второй платёж.',
  same: 'Тот же адрес. ',
  sameHint: 'Следствие сразу свяжет оба эпизода. На вывод денег останется меньше времени.',
  fresh: 'Новый адрес. ',
  freshHint: 'Второй платёж придёт на отдельный адрес. Связь между эпизодами придётся доказывать.',
  privacy: 'Адрес известен, но закрытые операции не показывают, кто кому платил и сколько. Привязать их к этому адресу нельзя.',
  proceed: 'Здесь не нужно угадывать получателя. Нажмите «Продолжить», чтобы увидеть, что известно следствию.',
  readings: 'Шкалы AQYL показывают, что уже известно следствию. Число выводов — сколько переводов по частям вы успеете сделать до задержания. Спешить с ответом не нужно.',
  drop: 'Дроп. ',
  dropHint: 'Посредник заберёт 30 % от выведенной суммы и может дать показания.',
  exchange: 'Биржа. ',
  exchangeHint: 'Посредника нет, но биржа передаст следствию ваше имя.',
}

const en: typeof ru = {
  receive: 'Getting paid',
  third: 'Target 3',
  noPublic: 'This target has no public payments.',
  known: 'Known address',
  sealed: 'Shielded transaction',
  next: 'Continue',
  dest: 'You’re the target',
  actII: 'Act II',
  linked: 'Cases linked',
  traced: 'Money traced',
  named: 'Identity',
  remaining: 'Withdrawals left',
  winter: 'Winter in Astana',
  resume: 'Back to the scene',
  hide: 'Hide interface',
  hint: 'Hint',
  caseFile: 'Case file',
  close: 'Close',
  trust: (value: number) => `Damir’s trust · ${value} out of 100`,
  receiveHint: 'Choose an address for the second payment.',
  same: 'Same address. ',
  sameHint: 'Investigators will link the two cases immediately. You’ll have less time to cash out.',
  fresh: 'New address. ',
  freshHint: 'The second payment will go to a different address. Investigators will have to prove the connection between the two cases.',
  privacy: 'You know the address, but these shielded transactions don’t show who paid whom or how much. You can’t link them to that address.',
  proceed: 'You don’t need to guess the recipient. Select Continue to see what investigators know.',
  readings: 'The AQYL gauges show what investigators know. If you cash out in installments, the counter shows how many transfers you can make before your arrest. There’s no timer.',
  drop: 'Money mule. ',
  dropHint: 'The intermediary will take 30% of the money you withdraw and may testify against you.',
  exchange: 'Exchange. ',
  exchangeHint: 'There’s no intermediary, but the exchange will give investigators your name.',
}

export const turningText = { ru, en } satisfies Record<Language, typeof ru>
