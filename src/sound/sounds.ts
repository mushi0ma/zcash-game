// Какие звуки есть в игре и из чего они состоят. Только данные, код трогать не нужно.
// Сами звуки временные: их выберет команда. Послушать и подобрать числа можно на странице /sound.html.
// Вместо рецепта можно поставить готовый файл: { file: 'sounds/click.ogg' }, файлы лежат в public/sounds.

import type { GameEvent, View } from '../game/engine.ts'

/** Один слой: генератор, его громкость во времени и фильтр. Время в секундах, частота в герцах. */
export interface Layer {
  source: 'sine' | 'triangle' | 'square' | 'sawtooth' | 'noise'
  /** Высота тона. Для шума не нужна. */
  freq?: number
  /** К какой высоте тон съезжает к концу слоя. */
  to?: number
  /** Задержка от начала звука. */
  at?: number
  /** За сколько звук набирает громкость и за сколько затихает. */
  attack: number
  decay: number
  /** Громкость слоя, 0–1. */
  gain: number
  filter?: { type: 'lowpass' | 'highpass' | 'bandpass'; freq: number; to?: number; q?: number }
}

export interface Recipe {
  layers: Layer[]
  /** Сколько звука уходит в эхо, 0–1. */
  echo?: number
  /** На сколько случайно меняется высота при каждом запуске, чтобы повторы не были одинаковыми. 0.05 это ±5%. */
  vary?: number
}

/** Слой фона звучит всё время. sway: громкость плавно плавает, rate раз в секунду на долю depth. */
export interface HumLayer {
  source: Layer['source']
  freq?: number
  gain: number
  filter?: { type: 'lowpass' | 'highpass' | 'bandpass'; freq: number; q?: number }
  sway?: { rate: number; depth: number }
}

export interface Hum {
  hum: HumLayer[]
  echo?: number
}

export interface SoundFile {
  file: string
  gain?: number
}

export type Effect = Recipe | SoundFile
export type Ambience = Hum | SoundFile

export const EFFECTS = {
  // Их запускает интерфейс: у движка таких событий нет.
  click: { vary: 0.04, layers: [{ source: 'triangle', freq: 900, to: 600, attack: 0.002, decay: 0.05, gain: 0.3 }] },
  open: {
    vary: 0.05,
    layers: [
      { source: 'noise', attack: 0.01, decay: 0.12, gain: 0.25, filter: { type: 'bandpass', freq: 1200, to: 2600, q: 1.5 } },
      { source: 'sine', freq: 520, attack: 0.005, decay: 0.12, gain: 0.2 },
    ],
  },
  reveal: {
    echo: 0.4,
    layers: [
      { source: 'noise', attack: 0.25, decay: 0.2, gain: 0.25, filter: { type: 'bandpass', freq: 400, to: 3000, q: 2 } },
      { source: 'sine', freq: 330, at: 0.25, attack: 0.01, decay: 0.7, gain: 0.3 },
      { source: 'sine', freq: 495, at: 0.32, attack: 0.01, decay: 0.8, gain: 0.2 },
    ],
  },
  // Охота
  linkYes: {
    echo: 0.15,
    layers: [
      { source: 'triangle', freq: 440, attack: 0.005, decay: 0.12, gain: 0.35 },
      { source: 'triangle', freq: 660, at: 0.08, attack: 0.005, decay: 0.2, gain: 0.35 },
    ],
  },
  linkNo: { vary: 0.03, layers: [{ source: 'triangle', freq: 240, to: 190, attack: 0.005, decay: 0.16, gain: 0.4 }] },
  attackOk: {
    echo: 0.25,
    layers: [
      { source: 'triangle', freq: 392, attack: 0.005, decay: 0.2, gain: 0.3 },
      { source: 'triangle', freq: 494, at: 0.1, attack: 0.005, decay: 0.2, gain: 0.3 },
      { source: 'triangle', freq: 587, at: 0.2, attack: 0.005, decay: 0.45, gain: 0.35 },
    ],
  },
  attackFail: {
    echo: 0.15,
    layers: [
      { source: 'sawtooth', freq: 196, to: 150, attack: 0.01, decay: 0.35, gain: 0.25, filter: { type: 'lowpass', freq: 900, to: 300 } },
      { source: 'sine', freq: 98, attack: 0.01, decay: 0.35, gain: 0.35 },
    ],
  },
  outOfTries: {
    echo: 0.35,
    layers: [
      { source: 'sine', freq: 110, to: 70, attack: 0.02, decay: 0.9, gain: 0.5 },
      { source: 'noise', attack: 0.01, decay: 0.4, gain: 0.2, filter: { type: 'lowpass', freq: 500 } },
    ],
  },
  // Следствие
  trustUp: { layers: [{ source: 'sine', freq: 392, to: 523, attack: 0.02, decay: 0.3, gain: 0.35 }] },
  trustDown: { layers: [{ source: 'sine', freq: 392, to: 277, attack: 0.02, decay: 0.35, gain: 0.35 }] },
  timeMore: {
    layers: [
      { source: 'square', freq: 700, attack: 0.001, decay: 0.03, gain: 0.15 },
      { source: 'square', freq: 900, at: 0.16, attack: 0.001, decay: 0.03, gain: 0.15 },
    ],
  },
  timeLess: {
    layers: [
      { source: 'square', freq: 900, attack: 0.001, decay: 0.03, gain: 0.15 },
      { source: 'square', freq: 600, at: 0.16, attack: 0.001, decay: 0.03, gain: 0.15 },
    ],
  },
  progressUp: {
    echo: 0.3,
    layers: [
      { source: 'sine', freq: 73, attack: 0.01, decay: 0.6, gain: 0.55 },
      { source: 'triangle', freq: 311, at: 0.05, attack: 0.01, decay: 0.5, gain: 0.2 },
    ],
  },
  progressDown: { echo: 0.3, layers: [{ source: 'noise', attack: 0.15, decay: 0.5, gain: 0.7, filter: { type: 'bandpass', freq: 900, to: 250, q: 1 } }] },
  // Суд
  disputeOk: {
    echo: 0.4,
    layers: [
      { source: 'triangle', freq: 330, attack: 0.005, decay: 0.3, gain: 0.35 },
      { source: 'triangle', freq: 415, at: 0.12, attack: 0.005, decay: 0.5, gain: 0.3 },
    ],
  },
  disputeWeak: { echo: 0.4, layers: [{ source: 'triangle', freq: 262, attack: 0.005, decay: 0.35, gain: 0.35 }] },
  disputeCaught: {
    echo: 0.5,
    layers: [
      { source: 'sawtooth', freq: 220, attack: 0.005, decay: 0.7, gain: 0.2, filter: { type: 'lowpass', freq: 1400, to: 250 } },
      { source: 'sawtooth', freq: 233, attack: 0.005, decay: 0.7, gain: 0.2, filter: { type: 'lowpass', freq: 1400, to: 250 } },
      { source: 'sine', freq: 55, attack: 0.005, decay: 0.8, gain: 0.4 },
    ],
  },
  phase: { echo: 0.3, layers: [{ source: 'noise', attack: 0.12, decay: 0.35, gain: 0.6, filter: { type: 'lowpass', freq: 300, to: 1400 } }] },
} satisfies Record<string, Effect>

export type EffectId = keyof typeof EFFECTS

/** Фон зависит от того, чьими глазами показан граф. */
export const AMBIENCE: Record<View['observer'], Ambience> = {
  player: {
    echo: 0.2,
    hum: [
      { source: 'sine', freq: 55, gain: 0.12, sway: { rate: 0.08, depth: 0.4 } },
      { source: 'noise', gain: 0.05, filter: { type: 'lowpass', freq: 400 }, sway: { rate: 0.05, depth: 0.5 } },
    ],
  },
  investigator: {
    echo: 0.3,
    hum: [
      { source: 'sine', freq: 49, gain: 0.14, sway: { rate: 0.5, depth: 0.5 } },
      { source: 'triangle', freq: 73.5, gain: 0.05, sway: { rate: 0.11, depth: 0.6 } },
      { source: 'noise', gain: 0.04, filter: { type: 'bandpass', freq: 700, q: 0.8 }, sway: { rate: 0.07, depth: 0.6 } },
    ],
  },
  court: {
    echo: 0.6,
    hum: [{ source: 'noise', gain: 0.25, filter: { type: 'lowpass', freq: 250 }, sway: { rate: 0.06, depth: 0.3 } }],
  },
}

export type AmbienceId = keyof typeof AMBIENCE

/** Сколько звуков может дать один ход. Иначе решение, доверие, время и смена сцены зазвучат кашей. */
export const MAX_AT_ONCE = 2

/** Звук события или null, если событие беззвучное. Чем раньше звук в списке IMPORTANT, тем он важнее. */
export function effectOf(e: GameEvent): EffectId | null {
  switch (e.type) {
    case 'open': return 'open'
    case 'link': return e.proven ? 'linkYes' : 'linkNo'
    case 'attack': return e.result === 'ok' ? 'attackOk' : 'attackFail'
    case 'out-of-tries': return 'outOfTries'
    case 'dispute': return ({ ok: 'disputeOk', weak: 'disputeWeak', caught: 'disputeCaught' } as const)[e.result]
    case 'trust': return e.to > e.from ? 'trustUp' : 'trustDown'
    case 'time': return e.to > e.from ? 'timeMore' : 'timeLess'
    case 'progress': {
      const sum = (p: typeof e.from) => p.linked + p.traced + p.named
      return sum(e.to) > sum(e.from) ? 'progressUp' : 'progressDown'
    }
    case 'phase': return 'phase'
    // Решение игрок принимает кнопкой, у неё уже есть click.
    case 'pact': case 'delegate': case 'chose': return null
  }
}

const IMPORTANT: EffectId[] = [
  'disputeCaught', 'disputeOk', 'disputeWeak', 'outOfTries', 'attackOk', 'attackFail', 'linkYes', 'linkNo', 'open',
  'progressUp', 'progressDown', 'timeLess', 'timeMore', 'trustDown', 'trustUp', 'phase',
]

/** Какие звуки сыграть после хода: самые важные, не больше MAX_AT_ONCE. */
export function effectsFor(events: GameEvent[]): EffectId[] {
  const ids = new Set(events.flatMap((e) => effectOf(e) ?? []))
  return IMPORTANT.filter((id) => ids.has(id)).slice(0, MAX_AT_ONCE)
}
