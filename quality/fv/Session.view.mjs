export const title = 'История партии и ревизия'

export const state = ({ history }) => ['Пролог', 'Охота началась', 'Открыт адрес'][history]

const labels = {
  Play: 'продолжить или открыть адрес',
  NoChange: 'проверить неподтверждённую связь',
  ResetSession: 'перезапустить',
  ImportHistory: 'восстановить историю',
  StaleTurn: 'отклонить устаревший ход',
  InvalidTurn: 'отклонить недоступный ход',
  InvalidSave: 'отклонить сохранение',
}

export const step = (action) => labels[action]
