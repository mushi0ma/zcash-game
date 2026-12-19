export const title = 'Сверка квитанций Марата'
export const state = ({ kind }) => ({
  empty: 'Стол свободен', single: 'Первая квитанция', mismatch: 'Платежи различаются',
  pair: 'Совпали получатель и сумма', miss: 'Третья не подходит', solved: 'Найден повтор заказа',
})[kind]

export function step(action, from, to) {
  if (to.kind === 'empty') return 'очистить стол'
  const count = state => [state.a, state.b, state.c].filter(Boolean).length
  if (count(from) > count(to)) return 'снять квитанцию'
  if (count(from) === count(to)) return 'заменить квитанцию'
  return 'добавить квитанцию'
}
