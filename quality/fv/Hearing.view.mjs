export const title = 'Перекрёстный допрос'

const progress = ['Нет записи', 'Есть ответ', 'Есть уточнение']

export function state({ topic, pressed, exhibited, choice, replies, witness, trail }) {
  const discussion = topic === '-' ? 'Лист защиты' : pressed ? 'Уточнение получено' : 'Вопрос задан'
  return {
    Допрос: discussion,
    'Протокол о свидетеле': progress[witness],
    'Протокол о деньгах': progress[trail],
    Материал: exhibited === '-' ? 'Нет документа' : 'Документ предъявлен',
    Позиция: replies ? 'Ответ передан суду' : choice === '-' ? 'Решение не принято'
      : choice === 'silence' ? 'Выбрано молчание' : 'Выбрано возражение',
  }
}

export const step = (action, from) => ({
  AskWitness: 'спросить свидетеля', AskTrail: 'спросить о деньгах',
  Back: 'отложить вопрос', Press: from.topic === 'witness' ? 'уточнить показания' : 'уточнить путь денег',
  ShowFirst: 'показать документ', ShowSecond: 'показать документ',
  SelectFirst: 'выбрать возражение', SelectSecond: 'выбрать возражение',
  Silence: 'выбрать молчание', Confirm: 'подтвердить', RejectRepeat: 'повтор отклонён',
})[action]
