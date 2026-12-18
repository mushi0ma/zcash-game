export const title = 'Доски Марата и Тимура'

export function state({ target, opened, linked }) {
  if (target === 1) return ['Марат', 'Образец доступен, открыто ' + opened.length + ' из 3']
  const second = opened.includes(2) || opened.includes(4)
  if (!second) return ['Тимур', linked.length ? 'Подтверждена A1–A4' : 'Видна пара входов A1–A4']
  if (linked.length === 2) return ['Тимур', opened.includes(3) || opened.includes(4)
    ? 'Подтверждены обе пары, образец доступен' : 'Обе пары, нужен третий платёж']
  if (!linked.length) return ['Тимур', 'Видны обе пары входов']
  return ['Тимур', 'Обе пары видны, подтверждена ' + (linked.includes(14) ? 'A1–A4' : 'A2–A4')]
}

export function step(action, from, to) {
  if (action === 'Open') return 'открыть A' + to.opened.find(a => !from.opened.includes(a))
  if (action === 'Link') return to.linked.find(pair => !from.linked.includes(pair)) === 14
    ? 'связать A1 и A4' : 'связать A2 и A4'
  return 'проверить неподтверждённую пару'
}
