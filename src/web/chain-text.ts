import type { Language } from './i18n.ts'

const ru = {
  title: 'Цепочка платежей',
  subtitle: 'Вымышленные платежи · 1–2 мин',
  origin: 'Начало',
  closed: 'Закрытый платёж',
  slots: ['Звено 1', 'Звено 2', 'Версия', 'Закрыто'],
  prompts: [
    'Буквы обозначают адреса. Деньги пришли на K. Выберите платёж, который позже ушёл с K.',
    'Продлите цепочку. Какой платёж позже ушёл с адреса получателя в первом звене?',
    'Для версии ищите ту же сумму, что в начале, почти в то же время, но между другими адресами.',
    'Что нельзя проверить без ключа просмотра? Положите этот платёж отдельно.',
  ],
  ready: 'Проверьте вывод или выберите место, где хотите заменить улику.',
  fix: 'Выберите другую строку. Улики поменяются местами.',
  hidden: 'У закрытого платежа видим только время. Для связи этого мало.',
  gap: (a: string) => 'Цепочка обрывается. Ищите отправку с адреса ' + a + ' после поступления.',
  coincidence: (a: string) => 'Сумма совпадает, но отправитель другой. Для связи нужен адрес ' + a + '.',
  amount: 'Сравните сумму с первым платежом в 21:08.',
  visible: 'Оба адреса видны. Здесь нужен платёж со скрытыми участниками.',
  check: 'Проверить вывод',
  retry: 'Заново',
  skip: 'Пропустить и продолжить',
  next: 'Продолжить сюжет',
  done: 'Где обрывается след',
  finding: [
    ['R → K → M → T', 'Адреса K и M сначала получили деньги, затем отправили. Это сильная связь между платежами. Она не доказывает, что дальше пошли те же монеты или что за адресами стоит один человек.'],
    ['21:09 · N → P', 'Та же сумма через минуту — повод проверить версию. Общего адреса нет, поэтому присоединить платёж к цепочке нельзя.'],
    ['21:14 · Закрытый платёж', 'Без подходящего ключа просмотра неизвестны отправитель, получатель и сумма. В деле третьей цели тоже нельзя связать платёж с известным адресом по одному времени.'],
  ],
}
const en: typeof ru = {
  title: 'Payment chain',
  subtitle: 'Fictional payments · 1–2 min',
  origin: 'Start',
  closed: 'Shielded payment',
  slots: ['Link 1', 'Link 2', 'Lead', 'Unknown'],
  prompts: [
    'Letters stand for addresses. K received a payment. Pick a later payment sent from K.',
    'Extend the chain. Find a later payment sent from the address that received money in your first link.',
    'Set aside a lead. Look for the starting amount at nearly the same time, but between different addresses.',
    'Which payment can’t you trace without a viewing key? Set it aside.',
  ],
  ready: 'Select a slot to replace a slip or check your findings.',
  fix: 'Choose another row to swap the two slips.',
  hidden: 'Start with public information. Only the time is visible on the shielded slip.',
  gap: (a: string) => 'There’s a gap. Look for a payment sent from ' + a + ' after the money arrived.',
  coincidence: (a: string) => 'The amount matches, but the sender differs. Look for a payment from ' + a + '.',
  amount: 'Compare the amount with the payment at 21:08.',
  visible: 'Both addresses are visible. Look for the payment with hidden participants.',
  check: 'Check findings',
  retry: 'Start over',
  skip: 'Skip and continue',
  next: 'Continue story',
  done: 'Where the trail ends',
  finding: [
    ['R → K → M → T', 'K and M each received a payment and later sent one. The shared addresses strongly link the payments. They don’t prove the same coins moved or that one person controls the addresses.'],
    ['21:09 · N → P', 'The same amount a minute later is a lead. With no shared address, there’s no basis to add this payment to the chain.'],
    ['21:14 · Shielded payment', 'Without a suitable viewing key, the sender, recipient and amount remain unknown. Time alone can’t tie a payment to the known address in the third target’s file either.'],
  ],
}

export const chainText: Record<Language, typeof ru> = { ru, en }
