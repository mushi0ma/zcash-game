// Звук для интерфейса: громкости, эффекты, фон.
//
//   const sound = createSound()
//   button.onclick = () => { sound.unlock(); sound.play('click') }   браузер разрешает звук только после клика
//   sound.react(r.events)                                            звуки хода
//   sound.ambience(v.observer)                                       фон сцены, повторный вызов ничего не меняет

import type { GameEvent } from '../game/engine.ts'
import { AMBIENCE, EFFECTS, effectsFor, type Ambience, type AmbienceId, type Effect, type EffectId, type SoundFile } from './sounds.ts'
import { echoOf, fadeOut, playHum, playRecipe, type Voice } from './synth.ts'

export type Channel = 'master' | 'effects' | 'ambience'
export type Volumes = Record<Channel, number>

export const DEFAULT_VOLUMES: Volumes = { master: 0.8, effects: 1, ambience: 0.6 }

/** Одновременно звучит не больше стольких эффектов, самый старый уступает место. */
const MAX_VOICES = 12
/** Тот же звук чаще этого не повторяется: двойной клик не должен бить по ушам. */
const REPEAT_AFTER = 0.04
/** Пауза между двумя звуками одного хода. */
const STAGGER = 0.22

/** Тихое проходит как есть, громче KNEE плавно прижимается и не выходит за 1. */
export function softClip(knee = 0.6, points = 2049): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(points)
  for (let i = 0; i < points; i++) {
    const x = (i / (points - 1)) * 2 - 1
    const over = Math.abs(x) - knee
    curve[i] = over <= 0 ? x : Math.sign(x) * (knee + (1 - knee) * Math.tanh(over / (1 - knee)))
  }
  return curve
}

export interface Bank {
  effects: Record<EffectId, Effect>
  ambience: Record<AmbienceId, Ambience>
}

export function createSound(volumes: Volumes = DEFAULT_VOLUMES, bank: Bank = { effects: EFFECTS, ambience: AMBIENCE }) {
  const level = { ...volumes }
  let on: ReturnType<typeof build> | null = null
  let wanted: AmbienceId | null = null
  let changeId = 0
  let hum: { id: AmbienceId; voice: Promise<Voice | null> } | null = null
  const voices: Voice[] = []
  const last = new Map<EffectId, number>()
  const files = new Map<string, Promise<AudioBuffer | null>>()

  function build() {
    const ctx = new AudioContext()
    // Несколько громких звуков сразу не должны хрипеть. DynamicsCompressorNode не подходит:
    // в Chrome он глушит самый первый звук после запуска, а срез пиков ничего не запоминает.
    const limit = new WaveShaperNode(ctx, { curve: softClip(), oversample: '2x' })
    const gain = (to: AudioNode, value: number) => {
      const g = new GainNode(ctx, { gain: value })
      g.connect(to)
      return g
    }
    limit.connect(ctx.destination)
    const master = gain(limit, level.master)
    const channel = (value: number) => {
      const bus = gain(master, value)
      const echo = echoOf(ctx)
      echo.connect(bus)
      return { bus, echo }
    }
    return { ctx, master, effects: channel(level.effects), ambience: channel(level.ambience) }
  }

  function load(ctx: AudioContext, url: string) {
    if (!files.has(url))
      files.set(url, fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
        .then((b) => ctx.decodeAudioData(b))
        .catch((e) => (console.warn(`звук ${url} не загрузился: ${e.message}`), null)))
    return files.get(url)!
  }

  async function playFile(ctx: AudioContext, f: SoundFile, out: AudioNode, loop: boolean, fade: number, when = 0): Promise<Voice | null> {
    const change = changeId
    const buffer = await load(ctx, f.file)
    // Пока шла загрузка, игрок мог вернуться в пролог или перейти в суд.
    if (!buffer || on?.ctx !== ctx || change !== changeId) return null
    if (!loop && (document.hidden || !level.master || !level.effects)) return null
    const g = new GainNode(ctx, { gain: 0 })
    const start = Math.max(when, ctx.currentTime)
    g.gain.setValueAtTime(0, start)
    g.gain.linearRampToValueAtTime(f.gain ?? 1, start + fade)
    const src = new AudioBufferSourceNode(ctx, { buffer, loop })
    src.connect(g).connect(out)
    src.onended = () => g.disconnect()
    src.start(start)
    return { stop: (x = 0.03) => fadeOut(ctx, g, [src], x) }
  }

  function keep(v: Voice) {
    voices.push(v)
    if (voices.length > MAX_VOICES) voices.shift()!.stop()
  }
  const drop = (v: Voice) => void (voices.includes(v) && voices.splice(voices.indexOf(v), 1))

  function play(id: EffectId, delay = 0) {
    // Сразу после unlock() контекст ещё просыпается: звук встанет в очередь и не потеряется.
    if (!on || document.hidden) return
    const { ctx, effects } = on
    const when = ctx.currentTime + delay
    if (when - (last.get(id) ?? -1) < REPEAT_AFTER) return
    last.set(id, when)
    const s = bank.effects[id]
    if ('file' in s) return void playFile(ctx, s, effects.bus, false, 0.002, when).then((v) => v && keep(v))
    const v: Voice = playRecipe(ctx, s, effects.bus, effects.echo, when, Math.random(), () => drop(v))
    keep(v)
  }

  function ambience(id: AmbienceId | null) {
    wanted = id
    if (!on || hum?.id === (id ?? undefined)) return
    changeId++
    hum?.voice.then((v) => v?.stop(1.5))
    hum = null
    if (!id) return
    const { ctx, ambience: a } = on
    const s = bank.ambience[id]
    hum = { id, voice: 'file' in s ? playFile(ctx, s, a.bus, true, 1.5) : Promise.resolve(playHum(ctx, s, a.bus, a.echo)) }
  }

  const setPaused = (ctx: AudioContext, paused: boolean) => {
    void (paused ? ctx.suspend() : ctx.resume()).catch((error: unknown) => {
      if (on?.ctx === ctx) console.warn(paused ? 'Не удалось приостановить звук' : 'Не удалось возобновить звук', error)
    })
  }

  const visible = () => {
    if (on) setPaused(on.ctx, document.hidden)
  }

  return {
    /** Включить звук. Вызывать из обработчика клика или клавиши, можно каждый раз. До этого остальные вызовы молча ничего не делают. */
    unlock() {
      if (!on) {
        on = build()
        document.addEventListener('visibilitychange', visible)
        for (const s of [...Object.values(bank.effects), ...Object.values(bank.ambience)]) if ('file' in s) void load(on.ctx, s.file)
      }
      // Не ждём: без клика браузер не ответит никогда.
      if (on.ctx.state !== 'running') setPaused(on.ctx, false)
      ambience(wanted)
    },
    play,
    // Короткий акцент имеет смысл только в момент жеста. Позднюю загрузку не озвучиваем.
    prepareCue(file: SoundFile) {
      const channel = on
      let ready = false
      if (channel) void load(channel.ctx, file.file).then(buffer => { ready = Boolean(buffer) })
      return (signal: AbortSignal) => {
        if (!ready || !channel || channel !== on || signal.aborted || channel.ctx.state !== 'running') return
        void playFile(channel.ctx, file, channel.effects.bus, false, 0.002).then(voice => {
          if (!voice) return
          if (signal.aborted) voice.stop()
          else signal.addEventListener('abort', () => voice.stop(), { once: true })
        })
      }
    },
    /** Звуки хода: сюда отдаём events из act(). */
    react: (events: GameEvent[]) => effectsFor(events).forEach((id, i) => play(id, i * STAGGER)),
    /** Фон сцены. null: тишина. */
    ambience,
    /** Текущие громкости, 0–1. Их можно сохранить и передать в createSound(). */
    volumes: (): Volumes => ({ ...level }),
    setVolume(ch: Channel, value: number) {
      level[ch] = Math.max(0, Math.min(1, value))
      if (!on) return
      const node = ch === 'master' ? on.master : on[ch].bus
      node.gain.setTargetAtTime(level[ch], on.ctx.currentTime, 0.02)
    },
    /** Выключить звук насовсем, например при закрытии страницы игры. */
    async close() {
      document.removeEventListener('visibilitychange', visible)
      const ctx = on?.ctx
      on = null
      hum = null
      voices.length = 0
      files.clear()
      await ctx?.close()
    },
  }
}
