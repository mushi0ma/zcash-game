import type { Phase } from '../game/engine.ts'
import { createSound, DEFAULT_VOLUMES, type Channel, type Volumes } from './player.ts'
import { EFFECTS } from './sounds.ts'

const preference = 'zcash-game-audio'
const investigation = { file: 'sounds/investigation.ogg' }
const bank = {
  effects: { ...EFFECTS, open: { file: 'sounds/evidence-open.wav' } },
  ambience: { player: investigation, investigator: investigation, court: { file: 'sounds/court.ogg' } },
}

function readPreferences() {
  const levels: Volumes = { ...DEFAULT_VOLUMES }
  try {
    const saved = JSON.parse(localStorage.getItem(preference) ?? 'null')
    for (const key of ['master', 'ambience', 'effects'] as const) {
      const value = saved?.[key]
      if (typeof value === 'number' && value >= 0 && value <= 1) levels[key] = value
    }
    return { levels, muted: saved?.muted === true }
  } catch {
    return { levels, muted: false }
  }
}

export function gameAudio() {
  const settings = readPreferences()
  const { levels } = settings
  const sound = createSound(levels, bank)
  let phase: Phase = 'prologue'
  let unavailable = false
  let temporary = false

  function unlock() {
    if (unavailable || settings.muted || !levels.master) return
    try {
      sound.unlock()
    } catch {
      // Web Audio может отсутствовать или быть запрещён настройками браузера.
      unavailable = true
    }
  }

  function apply(channel: Channel) {
    sound.setVolume(channel, channel === 'master' && settings.muted ? 0 : levels[channel])
    if (phase !== 'prologue') unlock()
    try {
      localStorage.setItem(preference, JSON.stringify({ ...levels, muted: settings.muted }))
      temporary = false
    } catch {
      temporary = true
    }
  }

  window.addEventListener('pagehide', event => {
    if (!event.persisted) void sound.close().catch(() => console.warn('Не удалось закрыть звуковой контекст.'))
  })

  return {
    unlock,
    scene(next: Phase) {
      phase = next
      const court = phase === 'defense' || phase === 'court' || phase === 'end'
      sound.ambience(phase === 'prologue' ? null : court ? 'court' : 'investigator')
    },
    verdictCues() {
      if (settings.muted || !levels.master || !levels.effects) return
      return {
        print: sound.prepareCue({ file: 'sounds/verdict-print.wav' }),
        stamp: sound.prepareCue({ file: 'sounds/verdict-stamp.wav' }),
      }
    },
    evidence() {
      if (!settings.muted && levels.master && levels.effects) sound.play('open')
    },
    get muted() { return settings.muted },
    get unavailable() { return unavailable },
    get temporary() { return temporary },
    levels,
    toggle() {
      settings.muted = !settings.muted
      apply('master')
    },
    volume(channel: Channel, percent: number) {
      levels[channel] = percent / 100
      apply(channel)
    },
  }
}
