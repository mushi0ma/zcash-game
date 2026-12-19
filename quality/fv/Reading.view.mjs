export const title = 'Записки и эпилог'

export function state({ ended, page }) {
  const place = ended ? 'Финал' : 'Игра до финала'
  if (page === 'closed') return place
  if (page === 'notes') return place + ' · записки'
  return page === 'first' ? 'Начало эпилога' : 'Конец эпилога'
}

export const step = (action, from) => ({
  Notes: 'прочитать записки',
  Epilogue: 'открыть эпилог',
  NextPage: from.page === 'first' ? 'читать дальше' : 'завершить чтение',
  Back: 'назад',
  Close: 'закрыть',
  Redraw: 'обновить сцену',
})[action]
