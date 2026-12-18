// Синтез: превращает рецепт из sounds.ts в звук. Работает и вживую, и в OfflineAudioContext,
// поэтому звук можно проверить и нарисовать без колонок.

import type { Hum, HumLayer, Layer, Recipe } from './sounds.ts'

const SILENCE = 0.0001

/** Повторяемая случайность: шум и эхо должны быть одинаковыми при каждом запуске. */
function seeded(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const noises = new WeakMap<BaseAudioContext, AudioBuffer>()

/** Два секундных куска белого шума, один на весь контекст. */
function noise(ctx: BaseAudioContext): AudioBuffer {
  const ready = noises.get(ctx)
  if (ready) return ready
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
  const out = buffer.getChannelData(0)
  const rnd = seeded(1)
  for (let i = 0; i < out.length; i++) out[i] = rnd() * 2 - 1
  noises.set(ctx, buffer)
  return buffer
}

/** Эхо помещения: затухающий шум, который со временем становится глуше. */
export function echoOf(ctx: BaseAudioContext, seconds = 1.8): ConvolverNode {
  const buffer = ctx.createBuffer(2, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch)
    const rnd = seeded(10 + ch)
    let smooth = 0
    for (let i = 0; i < out.length; i++) {
      const t = i / out.length
      smooth += (rnd() * 2 - 1 - smooth) * (0.6 - 0.5 * t)
      out[i] = smooth * Math.exp(-6.9 * t)
    }
  }
  const node = ctx.createConvolver()
  node.buffer = buffer
  return node
}

function sourceOf(ctx: BaseAudioContext, layer: Layer | HumLayer, pitch: number): AudioScheduledSourceNode & { frequency?: AudioParam } {
  if (layer.source === 'noise') {
    const n = ctx.createBufferSource()
    n.buffer = noise(ctx)
    n.loop = true
    n.playbackRate.value = pitch
    return n
  }
  const osc = ctx.createOscillator()
  osc.type = layer.source
  osc.frequency.value = (layer.freq ?? 440) * pitch
  return osc
}

function filterOf(ctx: BaseAudioContext, f: NonNullable<Layer['filter']>): BiquadFilterNode {
  const node = ctx.createBiquadFilter()
  node.type = f.type
  node.frequency.value = f.freq
  node.Q.value = f.q ?? 0.7
  return node
}

export const lengthOf = (r: Recipe): number => Math.max(0, ...r.layers.map((l) => (l.at ?? 0) + l.attack + l.decay))

/** Запущенный звук. stop плавно убирает его за fade секунд. */
export interface Voice {
  stop: (fade?: number) => void
}

/** Сыграть рецепт. random это число 0–1: насколько сдвинуть высоту в пределах vary. */
export function playRecipe(ctx: BaseAudioContext, r: Recipe, out: AudioNode, echo: AudioNode, when = ctx.currentTime, random = 0.5, done = () => {}): Voice {
  const voice = ctx.createGain()
  voice.connect(out)
  const send = r.echo ? ctx.createGain() : null
  if (send) {
    send.gain.value = r.echo!
    voice.connect(send).connect(echo)
  }
  const pitch = 1 + (random * 2 - 1) * (r.vary ?? 0)
  let left = r.layers.length
  const sources = r.layers.map((l) => {
    const t0 = when + (l.at ?? 0)
    const t1 = t0 + l.attack
    const t2 = t1 + l.decay
    const src = sourceOf(ctx, l, pitch)
    if (src.frequency && l.freq && l.to) {
      src.frequency.setValueAtTime(l.freq * pitch, t0)
      src.frequency.exponentialRampToValueAtTime(l.to * pitch, t2)
    }
    let tail: AudioNode = src
    if (l.filter) {
      const f = filterOf(ctx, l.filter)
      if (l.filter.to) {
        f.frequency.setValueAtTime(l.filter.freq, t0)
        f.frequency.exponentialRampToValueAtTime(l.filter.to, t2)
      }
      tail = tail.connect(f)
    }
    const env = ctx.createGain()
    env.gain.setValueAtTime(0, t0)
    env.gain.linearRampToValueAtTime(Math.max(l.gain, SILENCE), t1)
    env.gain.exponentialRampToValueAtTime(SILENCE, t2)
    tail.connect(env).connect(voice)
    src.start(t0)
    src.stop(t2)
    src.onended = () => {
      env.disconnect()
      if (--left > 0) return
      voice.disconnect()
      send?.disconnect()
      done()
    }
    return src
  })
  return { stop: (fade = 0.03) => fadeOut(ctx, voice, sources, fade) }
}

/** Запустить фон. Он звучит, пока не остановят. */
export function playHum(ctx: BaseAudioContext, h: Hum, out: AudioNode, echo: AudioNode, fadeIn = 1.5): Voice {
  const voice = ctx.createGain()
  voice.gain.setValueAtTime(0, ctx.currentTime)
  voice.gain.linearRampToValueAtTime(1, ctx.currentTime + fadeIn)
  voice.connect(out)
  const send = h.echo ? ctx.createGain() : null
  if (send) {
    send.gain.value = h.echo!
    voice.connect(send).connect(echo)
  }
  const sources = h.hum.flatMap((l) => {
    const src = sourceOf(ctx, l, 1)
    const level = ctx.createGain()
    level.gain.value = l.gain
    ;(l.filter ? src.connect(filterOf(ctx, l.filter)) : src).connect(level).connect(voice)
    src.start()
    if (!l.sway) return [src]
    const lfo = ctx.createOscillator()
    const depth = ctx.createGain()
    lfo.frequency.value = l.sway.rate
    depth.gain.value = l.gain * l.sway.depth
    lfo.connect(depth).connect(level.gain)
    lfo.start()
    return [src, lfo]
  })
  sources[0].onended = () => {
    voice.disconnect()
    send?.disconnect()
  }
  return { stop: (fade = 1.5) => fadeOut(ctx, voice, sources, fade) }
}

/** Плавно убрать звук: резкая остановка слышна как щелчок. */
export function fadeOut(ctx: BaseAudioContext, voice: GainNode, sources: AudioScheduledSourceNode[], fade: number) {
  if (ctx.state === 'closed') return
  const now = ctx.currentTime
  const current = voice.gain.value
  voice.gain.cancelScheduledValues(now)
  voice.gain.setValueAtTime(current, now)
  voice.gain.linearRampToValueAtTime(0, now + fade)
  for (const s of sources) s.stop(now + fade)
}

/** Посчитать звук без колонок: для проверки и чтобы нарисовать волну. Фон берётся коротким куском. */
export async function render(sound: Recipe | Hum, humSeconds = 4): Promise<AudioBuffer> {
  const rate = 44_100
  const seconds = 'hum' in sound ? humSeconds : lengthOf(sound) + (sound.echo ? 1.8 : 0) + 0.02
  const ctx = new OfflineAudioContext(2, Math.ceil(rate * seconds), rate)
  const echo = echoOf(ctx)
  echo.connect(ctx.destination)
  if ('layers' in sound && sound.echo) {
    // После остановки последней ноты Chromium может обрезать хвост эха. Держим вход до конца буфера.
    const silence = new ConstantSourceNode(ctx, { offset: 0 })
    silence.connect(echo)
    silence.start()
  }
  if ('hum' in sound) playHum(ctx, sound, ctx.destination, echo, 0.5)
  else playRecipe(ctx, sound, ctx.destination, echo, 0)
  return ctx.startRendering()
}
