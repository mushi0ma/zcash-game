import type { SceneView } from '../game/engine.ts'
import type { Topic } from './hearing-state.ts'
import type { Language } from './i18n.ts'

type Kind = SceneView['disputes'][number]['kind']

// The question, the defense's claim and the prosecution's reply all refer to the same exhibit.
export const subject = {
  witness: 'witness', mule: 'witness', marat: 'witness', timur: 'witness',
  amount: 'trail', common: 'trail', exchange: 'trail', key: 'trail',
} satisfies Record<Kind, Topic>

const ru = {
  witness: 'Дамир', prosecutor: 'Серикова', examination: 'Перекрёстный допрос',
  opening: 'Я видел, куда ушли наши деньги.',
  ask: { witness: 'Что именно ты видел сам?', trail: 'С чего ты взял, что это те же деньги?' },
  press: { witness: 'А у тебя была своя доля?', trail: 'Ты можешь проследить весь путь?' },
  firsthand: 'Я знаю адрес, куда платил Марат.',
  marat: 'С Маратом о переводе договаривался я.',
  timur: 'Перевода от Тимура добился я.',
  share: 'Да. Я получил свою долю. Но первый адрес я назвал верно.',
  exchange: 'Я сравнил суммы. На биржу пришло почти столько же. Я и решил, что наши.',
  drop: 'На выходе сумма почти та же. Вот я и решил, что это наши деньги.',
  indirect: 'Я видел отдельные переводы. Решил, что это наши деньги.',
  direct: 'Я видел, с каких адресов деньги перевели дальше.',
  open: 'Я могу показать адреса и суммы. Кто стоял за адресами, в записи не сказано.',
  public: 'Вижу вход и выход. Между ними в открытых записях пробел.',
  key: {
    refuse: 'Ключа у меня не было.',
    incoming: 'Ключ показывал мне поступления. Расходы по нему не видны.',
    full: 'Мне дали полный ключ. Движение по этому счёту можно проверить.',
    moved: 'Мне дали полный ключ, но только от прежнего счёта.',
    broken: 'Ты обещал показать поступления. Ключа я так и не получил.',
  },
  letters: 'Помимо слов свидетеля у нас есть переписка.',
  limit: 'Суд отделит личный интерес свидетеля от того, что он может подтвердить.',
  wrong: {
    witness: 'Этот лист касается показаний. Вернитесь к вопросу о том, что Дамир видел лично.',
    trail: 'Эта запись касается пути денег. Спросите, почему Дамир считает их теми же.',
  },
  case: {
    amount: ['Оспариваю, что из пула вышли те же деньги.', 'Суммы близки. Что ещё связывает эти две операции?'],
    common: ['Оспариваю, что этими адресами распоряжался один человек.', 'Адреса использованы вместе. Осталось установить, кто ими распоряжался.'],
    exchange: ['Оспариваю принадлежность счёта на бирже.', 'Биржа сообщила, на кого зарегистрирован счёт.'],
    witness: ['Дамир ошибается. Адрес, который он назвал, не мой.', 'Дамир участвовал в деле. Он назвал адрес, на который поступили деньги.'],
    mule: ['Оспариваю показания посредника о моей роли.', 'Посредник назвал человека, который поручил ему вывести деньги.'],
    marat: ['Адрес, на который платил Марат, мне не принадлежал.', 'Суд сопоставит переписку с адресом, на который перевёл деньги Марат.'],
    timur: ['Адрес, на который платил Тимур, мне не принадлежал.', 'Суд сопоставит переписку с адресом, на который перевёл деньги Тимур.'],
    key: ['Передача ключа сама по себе не доказывает владение счётом.', 'Передавший ключ мог видеть операции. Кто распоряжался средствами, суд оценит отдельно.'],
  },
  input: 'В закрытый пул', output: 'Из пула', gap: 'В открытых данных путь между ними не виден.',
  find: 'Предъявить документ', sheets: 'Материалы для допроса', show: 'Предъявить',
  back: 'Отложить вопрос', place: 'Взять за основу защиты', prepare: 'К уликам и ответу',
  choose: 'Выберите строку, чтобы подготовить возражение. Решение можно изменить до подтверждения.',
  hint: 'Вопросы не расходуют ответ. Суд выслушает одно возражение.',
  empty: 'Выберите улику выше или решите промолчать.', noAnswer: 'Оставляю обвинение без возражений.',
  position: 'Позиция защиты', change: 'Изменить ответ', return: 'К допросу', notes: 'Протокол',
  challenged: 'Вы оспорили улику №', reaction: 'Дамир отводит взгляд от микрофона.',
  lost: 'После возражения не доказано', stood: 'Ни одно обвинение не снято.',
  readOnly: 'Ключ позволяет просматривать операции. Распоряжаться деньгами с его помощью нельзя.',
  reminder: 'Суд может сверить ваши слова с ключом. Если он их опровергнет, к сроку добавят год.',
  placed: 'В черновике', silent: 'Выбрано молчание',
  showHint: 'Нажмите «Предъявить», чтобы услышать ответ. Нажмите на саму улику, чтобы сразу подготовить возражение.',
}

const en: typeof ru = {
  witness: 'Damir', prosecutor: 'Serikova', examination: 'Cross-examination',
  opening: 'I saw where our money went.',
  ask: { witness: 'What did you see for yourself?', trail: 'How do you know it was the same money?' },
  press: { witness: 'Did you get a share?', trail: 'Can you trace it all the way through?' },
  firsthand: 'I know the address Marat paid.',
  marat: 'I arranged the payment with Marat myself.',
  timur: 'I got Timur to send the money.',
  share: 'Yes. I got my share. But I gave them the right address.',
  exchange: 'Almost the same amount reached the exchange. I figured it was ours.',
  drop: 'Nearly the same amount came out. I thought the money was ours.',
  indirect: 'I saw separate payments. I assumed it was our money.',
  direct: 'I saw which addresses the payments came from.',
  open: 'I can show you the addresses and amounts. The record doesn’t name the people behind them.',
  public: 'I can see money going in and coming out. There’s a gap in the public record between them.',
  key: {
    refuse: 'I never had a viewing key.',
    incoming: 'My viewing key showed incoming payments. It didn’t show outgoing payments.',
    full: 'I had a full viewing key. You can check the activity on that account.',
    moved: 'I had a full viewing key, but only for the old account.',
    broken: 'You promised to show me incoming payments. I never got the key.',
  },
  letters: 'We have the messages as well as his testimony.',
  limit: 'The court will weigh his personal interest against what he can confirm.',
  wrong: {
    witness: 'This is about testimony. Ask Damir what he saw for himself.',
    trail: 'This concerns the money trail. Ask why Damir thinks it was the same money.',
  },
  case: {
    amount: ['I dispute that the same money came out of the pool.', 'The amounts are close. What else connects these transactions?'],
    common: ['I dispute that one person controlled both addresses.', 'The addresses were used together. We still have to establish who controlled them.'],
    exchange: ['I dispute ownership of the exchange account.', 'The exchange identified the registered account holder.'],
    witness: ['Damir is wrong. The address he named wasn’t mine.', 'Damir was involved. He identified the address that received the payment.'],
    mule: ['I dispute the middleman’s account of my role.', 'The middleman named the person who arranged the withdrawal.'],
    marat: ['The address Marat paid wasn’t mine.', 'We can compare the messages with the address Marat paid.'],
    timur: ['The address Timur paid wasn’t mine.', 'We can compare the messages with the address Timur paid.'],
    key: ['Handing over a viewing key doesn’t prove ownership.', 'The person who shared it could view payments. Who controlled the funds is a separate question.'],
  },
  input: 'Into the pool', output: 'Out of the pool', gap: 'The public record shows no path between them.',
  find: 'Present a document', sheets: 'Exhibits', show: 'Present',
  back: 'Set this aside', place: 'Use this in my defense', prepare: 'Exhibits and response',
  choose: 'Choose a line to draft an objection. You can change it until you confirm.',
  hint: 'Ask as many questions as you like. You get one objection.',
  empty: 'Choose an exhibit above or decide to remain silent.', noAnswer: 'I have no objection.',
  position: 'Defense position', change: 'Change response', return: 'Back to questioning', notes: 'Court record',
  challenged: 'You challenged evidence item', reaction: 'Damir looks away from the microphone.',
  lost: 'No longer proven after your objection', stood: 'No charges were dropped.',
  readOnly: 'A viewing key lets you see transactions. It doesn’t let you spend the funds.',
  reminder: 'The court can check your claim against the key. A false denial costs an extra year.',
  placed: 'Draft', silent: 'Silence selected',
  showHint: 'Select “Present” to hear the reply. Select the exhibit itself to draft an objection directly.',
}
export const hearingText = { ru, en }

export function testimony(frame: SceneView, topic: Topic, pressed: boolean, language: Language) {
  const t = hearingText[language]
  if (topic === 'trail') {
    const sealed = new Set(frame.graph.nodes.filter(n => n.kind === 'sealed').map(n => n.id))
    const shielded = frame.graph.payments.some(p => p.source === 'public' && sealed.has(p.to))
    if (!shielded) return pressed ? t.open : t.direct
    if (!pressed) {
      if (!frame.disputes.some(item => item.amounts)) return t.indirect
      return frame.destination === 'exchange' ? t.exchange : t.drop
    }
  }
  if (topic === 'witness' && pressed) return t.share
  const access = frame.pact?.status === 'broken' ? t.key.broken
    : frame.account === 'move' ? t.key.moved : frame.access ? t.key[frame.access] : ''
  if (topic === 'trail') return [t.public, access].join(' ')
  const items = [frame.delegated.includes('target1') ? t.marat : t.firsthand]
  if (frame.delegated.includes('target2')) items.push(t.timur)
  return [...items, access].join(' ')
}
