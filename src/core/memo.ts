// Поле memo в Zcash: ровно 512 байт, текст в UTF-8. Кириллица занимает 2 байта на букву.
export const MEMO_BYTES = 512

export const memoSize = (text: string) => new TextEncoder().encode(text).length

/** Memo в игре это обычный текст без служебных меток: сцена находит его по id шага. */
export function checkMemo(text: string): string | null {
  const n = memoSize(text)
  return n > MEMO_BYTES ? `memo ${n} байт, максимум ${MEMO_BYTES}` : null
}
