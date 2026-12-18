export const title = 'От пролога до итога'

const phases = {
  prologue: ['Пролог', 'Игрок'],
  'hunt:target1': ['Первая цель', 'Игрок'],
  'hunt:target2': ['Вторая цель', 'Игрок'],
  receive: ['Адрес приёма', 'Игрок'],
  'hunt:target3': ['Третья цель', 'Игрок'],
  dest: ['Канал вывода', 'Следствие'],
  hide: ['Способ перевода', 'Следствие'],
  key: ['Запрос ключа', 'Следствие'],
  account: ['Счёт', 'Следствие'],
  cash: ['Темп вывода', 'Следствие'],
  defense: ['Защита', 'Суд'],
  court: ['Приговор', 'Суд'],
  end: ['Итог', 'Суд'],
}

export const state = ({ phase }) => phases[phase][0]
export const group = ({ phase }) => phases[phase][1]
export const colors = { Игрок: 'blue', Следствие: 'teal', Суд: 'orange' }

const labels = {
  prologue: 'начать',
  'hunt:target1': 'письмо, образец или третья ошибка',
  'hunt:target2': 'письмо, образец или третья ошибка',
  receive: 'тот же или новый',
  'hunt:target3': 'продолжить',
  dest: 'дроп или биржа',
  hide: 'открыто или со скрытием',
  account: 'остаться или перейти',
  cash: 'сразу или частями',
  defense: 'возразить или молчать',
  court: 'продолжить',
}

const keyLabels = {
  defense: 'открытый вывод',
  account: 'скрытие и полный ключ',
  cash: 'скрытие, иной ответ',
}

export const step = (action, from, to) =>
  action === 'Delegate' ? 'поручить Дамиру' : from.phase === 'key' ? keyLabels[to.phase] : labels[from.phase] ?? action
