export const title = 'Повтор без изменения сохранённого финала'

export function state({ origin, stage }) {
  if (origin === 'main') return 'Исходный финал'
  return {
    key: 'Вопрос о ключе', account: 'Выбор счёта', cash: 'Срок вывода',
    defense: 'Повторная защита', court: 'Решение суда', end: 'Сравнение финалов',
  }[stage]
}

export const step = (action, from, to) => {
  if (to.origin === 'main') return 'вернуться, сбросить повтор или перезагрузить'
  if (from.stage === 'key') {
    if (to.stage === 'defense') return 'решить вопрос о ключе [открытый путь]'
    return to.stage === 'account' ? 'дать полный ключ' : 'дать входящий ключ или отказать'
  }
  return {
    ReplayKey: 'начать с ключа', ReplayDefense: 'начать с защиты',
    Stay: 'выбрать счёт', Move: 'выбрать счёт',
    Now: 'выбрать срок', Later: 'выбрать срок',
    Silence: 'промолчать или возразить', Dispute: 'промолчать или возразить',
    Finish: 'увидеть оба исхода',
  }[action] ?? 'действие отклонено'
}
