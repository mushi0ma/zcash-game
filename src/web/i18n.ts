import type { GameState, SceneView } from '../game/engine.ts'

type Decision = NonNullable<SceneView['decision']>
type EnglishQuestions = {
  [K in Decision['id']]: {
    question: string
    options: Record<NonNullable<GameState['choices'][K]>, string>
  }
}

const englishQuestions = {
  receive: {
    question: 'Where should the second victim send the money?',
    options: { same: 'Same address', fresh: 'New address' },
  },
  dest: {
    question: 'How will you cash out?',
    options: { drop: 'Use a money mule', exchange: 'Use my exchange account' },
  },
  hide: {
    question: 'What will you do with the money?',
    options: {
      public: 'Send a transparent payment now',
      together: 'Shield both amounts in one transaction',
      separate: 'Shield each amount separately',
    },
  },
  key: {
    question: 'Your accomplice wants a viewing key.',
    options: {
      full: 'Give him the full viewing key',
      incoming: 'Give him the incoming viewing key',
      refuse: 'Refuse',
    },
  },
  account: {
    question: 'You can’t revoke the key. Open a new account?',
    options: { stay: 'Keep the old account', move: 'Move everything to a new account' },
  },
  cash: {
    question: 'How will you withdraw the money?',
    options: { now: 'All at once', later: 'In different amounts over several weeks' },
  },
} satisfies EnglishQuestions

export function decisionLabels(decision: Decision, language: Language) {
  const translation = language === 'en' ? englishQuestions[decision.id] : undefined
  const labels: Readonly<Record<string, string>> | undefined = translation?.options
  return {
    question: translation?.question ?? decision.question,
    option: (item: Decision['options'][number]) => labels?.[item.id] ?? item.text,
  }
}

export function lessonLabel(decision: SceneView['lessons'][number]['decisions'][number], language: Language) {
  const options: Readonly<Record<string, string>> = englishQuestions[decision.id].options
  return language === 'en' ? options[decision.chosen] ?? decision.label : decision.label
}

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
