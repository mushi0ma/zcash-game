const ru = {
  title: 'Первая охота',
  chapter: 'Пролог  /  Зал суда',
  loading: 'Загрузка…',
  failed: 'Не удалось загрузить данные игры.',
  retry: 'Повторить загрузку',
  operation: (number: string) => `Операция ${number} · Закрыто`,
  start: 'Начать охоту',
  source: 'Сохранённая расшифровка · тестовая сеть',
  language: 'Язык',
  coverage: '',
  temporary: 'Язык сбросится при перезагрузке.',
  blocked: 'Сохранение не читается. Игра идёт без записи, исходная партия сохранена.',
  unavailable: 'Не удалось сохранить партию. Не закрывайте вкладку.',
}

export type Language = 'ru' | 'en'

export const intro = {
  ru,
  en: {
    title: 'The First Hunt',
    chapter: 'Prologue  /  Courtroom',
    loading: 'Loading…',
    failed: 'Could not load the game data.',
    retry: 'Try again',
    operation: (number: string) => `Transaction ${number} · Shielded`,
    start: 'Start the hunt',
    source: 'Previously decrypted data · Zcash testnet',
    language: 'Language',
    coverage: 'The story continues in Russian after the first AQYL screen.',
    temporary: 'Language resets on reload.',
    blocked: 'Could not read your saved game. You can play without saving. Your original save is intact.',
    unavailable: 'Could not save your game. Keep this tab open.',
  },
} satisfies Record<Language, typeof ru>

const key = 'zcash-game-language'

export function readLanguage(): Language {
  try {
    return localStorage.getItem(key) === 'en' ? 'en' : 'ru'
  } catch {
    return 'ru'
  }
}

export function saveLanguage(language: Language) {
  try {
    localStorage.setItem(key, language)
    return true
  } catch {
    return false
  }
}
