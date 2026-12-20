export const title = 'Третья цель и переход к AQYL'

export function state({ stage, checked, picked, committed }) {
  if (stage === 'target') return checked ? 'Пределы проверки' : 'Закрытые операции'
  if (stage === 'done') return committed === 'drop' ? 'Выбран посредник' : 'Выбрана биржа'
  return { '-': 'След игрока', drop: 'Условия посредника', exchange: 'Условия биржи' }[picked]
}

export const step = (action, from) => ({
  Inspect: from.checked ? 'вернуться к записям' : 'проверить связь',
  Continue: 'перейти к делу AQYL',
  PickDrop: 'изучить посредника',
  PickExchange: 'изучить биржу',
  Cancel: 'отменить',
  Confirm: 'подтвердить',
  RejectRepeat: 'повтор отклонён',
})[action]
