import type { SceneView } from '../game/engine.ts'
import { huntText } from './hunt/text.ts'
import type { Language } from './i18n.ts'

type Verdict = NonNullable<SceneView['verdict']>
type Charge = Verdict['charges'][number]

export const chargeNames = {
  fraud1: 'Fraud, count 1',
  fraud2: 'Fraud, count 2',
  laundering: 'Money laundering',
  group: 'Conspiracy',
} satisfies Record<Charge['id'], string>

export const endings = {
  full: 'The viewing key revealed everything.',
  partial: 'The viewing key revealed only part of the trail.',
  closed: 'Without the viewing key, investigators never found the money.',
  needless: 'The public record was enough. Investigators didn’t need a viewing key.',
} satisfies Record<Verdict['ending'], string>

// У связей и возражений в SceneView есть общий текст, но нет общего идентификатора.
const evidence = new Map([
  ['Заявление потерпевшего', 'Victim’s statement'],
  ['Данные биржи', 'Exchange records'],
  ['Показания дропа', 'The money mule’s testimony'],
  ['Показания сообщника', 'Your accomplice’s testimony'],
  ['Переписка с первой жертвой', 'Messages exchanged with the first victim'],
  ['Переписка со второй жертвой', 'Messages exchanged with the second victim'],
  ['Сообщник назвал свой адрес', 'Your accomplice identified his own address'],
  ['Ключ передал сам владелец', 'The account holder handed over the viewing key'],
  [huntText.ru.reason, huntText.en.reason],
  ['Спрятано и выведено почти одинаково', 'Similar amounts entered and left the shielded pool'],
  ['Адрес выведен из viewing key', 'Address derived from the viewing key'],
  ['Операция расшифрована ключом', 'Transaction decrypted with the viewing key'],
])

export function evidenceLabel(source: string, language: Language) {
  return language === 'en' ? evidence.get(source) ?? source : source
}

export const memoTranslations = new Map([
  ['Твоя доля за оба дела. Сразу не трать.', 'Your share for both jobs. Don’t spend it right away.'],
  ['Тут меньше, чем договаривались. Скинь ключ, сам посмотрю.', 'This is less than we agreed on. Send me the key. I’ll check for myself.'],
])

const plural = new Intl.PluralRules('ru')
function yearsRu(n: number) {
  const form = plural.select(n)
  return n + ' ' + (form === 'one' ? 'год' : form === 'few' ? 'года' : 'лет')
}
const yearsEn = (n: number) => n + (n === 1 ? ' year' : ' years')

const ru = {
  defense: 'Защита',
  verdict: 'Приговор',
  years: yearsRu,
  demand: (n: number) => 'Обвинение просит ' + yearsRu(n) + '.',
  charges: 'Позиция обвинения',
  grounds: {
    fraud1: 'Можно ли связать платёж Марата с подсудимым? Суд проверяет адрес и свидетельства о его владельце.',
    fraud2: 'Можно ли связать платёж Тимура с подсудимым? Суд проверяет адрес и свидетельства о его владельце.',
    laundering: 'Нужны две связи. Деньги потерпевших дошли до места вывода, а выводом распоряжался подсудимый.',
    group: 'Дамир назвал вас соучастником. Его слова могут подкрепить показания посредника или подтверждённая передача доли.',
  },
  status: { proven: 'Доказано', suspected: 'Подозрение', none: 'Не доказано' } satisfies Record<Charge['status'], string>,
  previous: 'Ключ Дамира открывает только прежний счёт.',
  hide: 'Скрыть данные ключа',
  compare: 'Сравнить с данными ключа',
  answer: 'Ваш ответ',
  explain: 'Можно оспорить одну улику или промолчать.',
  hidden: 'Связь скрыта в этой версии дела',
  submit: 'Подтвердить ответ',
  silence: 'Промолчать',
  confirmSilence: 'Подтвердить молчание',
  challenge: 'Оспорить улику № ',
  handoff: 'Дела Дамира · ',
  testimony: ' Поручение без условий усилило его показания.',
  term: 'Срок',
  kept: 'Осталось',
  response: {
    ok: 'Возражение ослабило улику.',
    weak: 'Возражение почти не повлияло на улику.',
    caught: 'Ключ опроверг ваши слова. Суд увеличил срок.',
  } satisfies Record<NonNullable<Verdict['disputeResult']>, string>,
  silent: 'Вы не оспаривали улики.',
  found: 'Деньги нашли и изъяли.',
  summary: 'Итог по делу',
  stolen: 'Получено от жертв · ',
  out: 'Выведено · ',
  review: 'Разбор дела',
  outcome: 'Как суд оценил отмывание денег',
  separate: 'Для этого обвинения хватило других доказательств. Ключ всё ещё мог повлиять на остальные обвинения и проверку ваших слов.',
  baseline: (n: number) => 'Без возражения при тех же письмах и решениях срок составил бы ' + yearsRu(n) + '.',
  empty: 'С этими письмами другие решения не сократили бы этот срок.',
  alternative: (items: string[]) => 'Другой выбор вместо ' + items.map(s => '«' + s + '»').join(' и ') + ' мог сократить срок без возражения ',
  limit: (n: number) => 'до ' + n + ' г.',
}

const en: typeof ru = {
  defense: 'Defense',
  verdict: 'Verdict',
  years: yearsEn,
  demand: (n: number) => 'The prosecution is asking for ' + yearsEn(n) + '.',
  charges: 'The prosecution’s case',
  grounds: {
    fraud1: 'Can the court trace Marat’s payment to the defendant? It checks the address and evidence of who controlled it.',
    fraud2: 'Can the court trace Timur’s payment to the defendant? It checks the address and evidence of who controlled it.',
    laundering: 'The court needs two links. The victims’ money reached the cash-out point, and the defendant controlled the withdrawal.',
    group: 'Damir named you as his accomplice. The middleman’s testimony or evidence of a payment to Damir can support his account.',
  },
  status: { proven: 'Proven', suspected: 'Suspected', none: 'Not proven' },
  previous: 'Damir’s viewing key only opens the old account.',
  hide: 'Hide viewing key data',
  compare: 'Compare with viewing key data',
  answer: 'Your response',
  explain: 'Challenge one piece of evidence or remain silent.',
  hidden: 'This link is hidden in this view of the case file',
  submit: 'Confirm response',
  silence: 'Remain silent',
  confirmSilence: 'Confirm silence',
  challenge: 'Challenge evidence #',
  handoff: 'Cases handled by Damir · ',
  testimony: ' Asking for an unconditional favor gave his testimony more weight.',
  term: 'Sentence',
  kept: 'Money left',
  response: {
    ok: 'Your objection weakened the evidence.',
    weak: 'Your objection had little effect on the evidence.',
    caught: 'The viewing key contradicted your statement. The court increased your sentence.',
  },
  silent: 'You didn’t challenge the evidence.',
  found: 'Investigators found and seized the money.',
  summary: 'Case summary',
  stolen: 'Received from victims · ',
  out: 'Cashed out · ',
  review: 'Case review',
  outcome: 'How the court assessed money laundering',
  separate: 'Other evidence was enough for this charge. The key could still affect the other counts or contradict your defense.',
  baseline: (n: number) => 'With the same letters and choices, your sentence without an objection would have been ' + yearsEn(n) + '.',
  empty: 'With these letters, no other choices could have reduced that sentence.',
  alternative: (items: string[]) => 'Changing ' + items.map(s => '“' + s + '”').join(' and ') + ' could have reduced the sentence without an objection ',
  limit: (n: number) => 'to ' + yearsEn(n) + '.',
}

export const trialText = { ru, en } satisfies Record<Language, typeof ru>
