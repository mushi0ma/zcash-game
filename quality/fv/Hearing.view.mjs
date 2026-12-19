export const title = 'Перекрёстный допрос'

export function state({ topic, pressed, exhibited, choice, replies }) {
  const discussion = topic === '-' ? 'Лист защиты' : pressed ? 'Уточнение получено' : 'Вопрос задан'
  return {
    Допрос: discussion,
    Материал: exhibited === '-' ? 'Нет документа' : 'Документ предъявлен',
    Позиция: replies ? 'Ответ передан суду' : choice === '-' ? 'Решение не принято'
      : choice === 'silence' ? 'Выбрано молчание' : 'Выбрано возражение',
  }
}

export const step = action => ({
  AskWitness: 'спросить свидетеля', AskTrail: 'спросить о деньгах',
  Back: 'отложить вопрос', Press: 'уточнить ответ',
  ShowFirst: 'показать документ', ShowSecond: 'показать документ',
  SelectFirst: 'выбрать возражение', SelectSecond: 'выбрать возражение',
  Silence: 'выбрать молчание', Confirm: 'подтвердить', RejectRepeat: 'повтор отклонён',
})[action]
