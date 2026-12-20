export const title = 'Приговор и три миниатюры за один показ'
export const state = ({ stage }) => ({
  idle: 'Вход', loading: 'Подготовка', sheets: 'Обвинения', printed: 'Точный срок',
  seal: 'Печать', mini: 'Миниатюра', done: 'Управление у игрока',
})[stage]

export const step = (name, from) => ({
  Action: 'действие игрока',
  Restore: 'восстановление',
  Reduced: 'движение отключено',
  Ready: 'материалы готовы',
  PrintTerm: 'напечатать срок',
  Stamp: 'удар [срок больше нуля]',
  Finish: from.stage === 'printed' ? 'завершить [ноль лет]' : 'завершить',
  Skip: 'пропуск или сбой',
  Failure: 'пропуск или сбой',
  LateReady: 'запоздалая загрузка',
  LateClose: 'повторный выход',
})[name]
