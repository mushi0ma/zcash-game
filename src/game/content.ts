// Настройки игры: кого грабим, что выбираем, сколько весят улики.
// Тексты здесь рабочие, чтобы движком можно было пользоваться. Их заменит сценарист.

export type TargetId = 'target1' | 'target2' | 'target3'
export type DecisionId = 'receive' | 'dest' | 'hide' | 'key' | 'account' | 'cash'

export const TARGETS: Record<TargetId, { name: string; intel: string; robbable: boolean }> = {
  target1: { name: 'Цель 1', intel: 'Один открытый адрес.', robbable: true },
  target2: { name: 'Цель 2', intel: 'Несколько открытых адресов.', robbable: true },
  target3: { name: 'Цель 3', intel: 'Только закрытый адрес.', robbable: false },
}

/**
 * Варианты дня для письма. Значения временные, их задаёт сценарист.
 * Верный день движок берёт из storyTime шага с условием robbed:… в scenario.json, он обязан быть в списке.
 */
export const HUNT_DAYS: Record<'target1' | 'target2', string[]> = {
  target1: ['2026-02-23', '2026-03-03', '2026-03-10'],
  target2: ['2026-03-02', '2026-03-17', '2026-03-24'],
}
/** После стольких неудач охота заканчивается сама, чтобы не было тупика. */
export const MAX_TRIES = 3

export const DECISIONS = {
  receive: {
    question: 'Куда принять деньги второй жертвы?',
    options: { same: 'На тот же адрес', fresh: 'На новый адрес' },
  },
  dest: {
    question: 'Через кого выводить?',
    options: { drop: 'Через дропа', exchange: 'На свой счёт на бирже' },
  },
  hide: {
    question: 'Что делать с деньгами?',
    options: {
      public: 'Перевести открыто, прямо сейчас',
      together: 'Спрятать всё одной операцией',
      separate: 'Прятать каждую сумму отдельно',
    },
  },
  key: {
    question: 'Сообщник просит ключ просмотра.',
    options: { full: 'Дать полный ключ', incoming: 'Дать ключ только на входящие', refuse: 'Отказать' },
  },
  account: {
    question: 'Ключ не отозвать. Завести новый счёт?',
    options: { stay: 'Остаться на старом', move: 'Перевести всё на новый' },
  },
  cash: {
    question: 'Как выводить?',
    options: { now: 'Всё сразу', later: 'Разными суммами, неделями' },
  },
} satisfies Record<DecisionId, { question: string; options: Record<string, string> }>

export type Choices = { [D in DecisionId]?: keyof (typeof DECISIONS)[D]['options'] }

export const TRUST = {
  start: 50,
  wrongGuess: -10,
  kept: 15,
  broken: -20,
  full: 30,
  incoming: -5,
  refuse: -30,
  /** Полный ключ показывает и исходящие: сообщник увидит, что счёт опустел. */
  sawMove: -50,
}

/**
 * Время до задержания: сколько выводов частями игрок успеет сделать, от min до max.
 * Его отнимают: общий адрес для двух эпизодов (следствие сразу их связывает), раздельное скрытие и отказ сообщнику.
 */
export const TIME = { base: 2, same: -1, separate: -1, full: 1, refuse: -1, min: 1, max: 3 }

/** Какую долю выведенного забирает дроп. */
export const DROP_SHARE = 0.3

/** Вес улик в суде. Это баланс игры, а не судебная практика. */
export const EVIDENCE = {
  /** Переписка с жертвой. Каждая ошибка при атаке оставляет лишние следы. */
  letters: 0.5,
  lettersPerMistake: 0.1,
  lettersMax: 0.7,
  /** Показания сообщника о первом адресе: рассерженный сообщник рассказывает подробнее. */
  accomplice: 0.5,
  accompliceAngry: 0.75,
  /** Каждое поручение усиливает показания непосредственного участника. */
  perDelegation: 0.1,
  brokenPact: 0.15,
  angryBelow: 40,
  exchange: 0.95,
  dropIdentity: 0.9,
  /** Дроп даёт показания, только если следствие до него дошло. */
  dropTestimony: 0.6,
  dropFoundAt: 0.4,
}

/** Насколько возражение ослабляет улику. Защита оспаривает одну. */
export const DISPUTE = {
  letters: 0.5,
  /** Сообщник сам под следствием и выгораживает себя. */
  accomplice: 0.4,
  drop: 0.5,
  /** Похожие суммы бывают и у чужих людей. */
  amount: 0.5,
  /** Документы биржи, общий вход и переданный ключ оспорить почти нельзя. */
  exchange: 0.1,
  commonInput: 0.1,
  keyOwner: 0.1,
  /** Отрицал то, что ключ уже показал: прибавка к сроку. */
  caughtYears: 1,
}

export const PROVEN = 0.65
export const SUSPECTED = 0.4

export type ChargeId = 'fraud1' | 'fraud2' | 'laundering' | 'group'
export const CHARGES: Record<ChargeId, { name: string; years: number }> = {
  fraud1: { name: 'Мошенничество, эпизод 1', years: 2 },
  fraud2: { name: 'Мошенничество, эпизод 2', years: 2 },
  laundering: { name: 'Отмывание', years: 4 },
  group: { name: 'Сговор', years: 1 },
}

export type EndingId = 'full' | 'partial' | 'closed' | 'needless'
export const ENDINGS: Record<EndingId, string> = {
  full: 'Ключ раскрыл всё.',
  partial: 'Ключ открыл только часть.',
  closed: 'Ключа нет, деньги так и не нашли.',
  needless: 'Ключ не понадобился: хватило того, что было открыто.',
}
