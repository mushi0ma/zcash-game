export const title = 'Слово Дамиру'

export function state({ stage, status }) {
  if (stage === 1) return 'Марат'
  if (stage === 2) return status === 'pending' ? 'Тимур, уже дали слово' : 'Тимур, можно дать слово'
  if (stage === 3) return status === 'pending' ? 'Дамир ждёт ключ' : 'Вопрос о ключе без обещания'
  return { kept: 'Слово сдержано', broken: 'Слово нарушено', none: 'Ответ без обещания' }[status]
}

export const step = action => ({
  Pattern: 'отправить по образцу', Delegate: 'поручить', Promise: 'дать слово',
  Full: 'полный ключ', Incoming: 'ключ на входящие', Refuse: 'отказаться',
  RejectRepeat: 'повтор отклонён', Other: 'другое действие',
})[action]
