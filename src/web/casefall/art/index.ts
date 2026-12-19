import type { Motion } from '../model.ts'
import { type Renderer, renderer } from './draw.ts'
import { mini, miniArt } from './mini.ts'
import { artwork, type Review } from './paper.ts'
import { stage } from './stage.ts'

async function picture(path: string) {
  const image = new Image()
  image.src = path
  await image.decode()
  return image
}

async function lettering() {
  const fonts = ['400 60px Literata', '600 60px Literata', '40px Text', '80px Marck']
  await Promise.all(fonts.map(async (font) => {
    const faces = await document.fonts.load(font, 'Приговор Verdict')
    if (!faces.length) throw Error('Court typeface unavailable')
  }))
}

// Poses correspond to the two victims, a statement and the witness in this order.
function sorted(data: Review): Review {
  const byId = new Map(data.charges.map((item) => [item.id, item]))
  const ids = ['fraud1', 'fraud2', 'laundering', 'group'] as const
  const charges = ids.map((id) => {
    const charge = byId.get(id)
    if (!charge) throw Error('Missing charge')
    return charge
  })
  return { ...data, charges }
}

async function materials(shot: Motion, ru: boolean) {
  if (shot.kind === 'glass') {
    const [inside, outside] = await Promise.all([
      picture('hunt/art/apartment-inside.png'),
      picture('hunt/art/apartment-outside.png'),
    ])
    return (r: Renderer) => {
      r.texture('inside', inside)
      r.texture('outside', outside)
    }
  }
  const bench = Promise.all([
    picture('assets/casefall/table.png'),
    picture('assets/casefall/paper.png'),
    lettering(),
  ])
  if (shot.kind === 'verdict') {
    const [[table, paper], marat, timur, witness] = await Promise.all([
      bench,
      picture('hunt/art/marat.png'),
      picture('hunt/art/timur.png'),
      picture('hunt/art/damir-witness.png'),
    ])
    return (r: Renderer) => {
      r.texture('table', table)
      artwork(r, { marat, timur, witness, paper }, ru, shot)
    }
  }
  const [table, paper] = await bench
  return (r: Renderer) => {
    r.texture('table', table)
    miniArt(r, paper, ru, shot)
  }
}

function resize(canvas: HTMLCanvasElement, longestSide: number) {
  const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight
  const scale = Math.min(window.devicePixelRatio, 1.5, longestSide / Math.max(w, h))
  const width = Math.round(w * scale), height = Math.round(h * scale)
  if (canvas.width !== width) canvas.width = width
  if (canvas.height !== height) canvas.height = height
}

export async function prepare(canvas: HTMLCanvasElement, shot: Motion, ru: boolean, signal: AbortSignal) {
  const data = shot.kind === 'verdict' ? sorted(shot) : shot
  const load = await materials(data, ru)
  signal.throwIfAborted()
  let previous = 0, slowFrames = 0, limit = 1600
  resize(canvas, limit)
  const r = renderer(canvas)
  try {
    load(r)
    r.check()
  } catch (e) {
    r.dispose()
    throw e
  }
  function draw(seconds: number) {
    // Keep the timeline intact on software rendering. Reduce resolution only
    // after consecutive slow frames and avoid reallocating on every frame.
    slowFrames = seconds - previous > 1 / 22 ? slowFrames + 1 : 0
    previous = seconds
    if (slowFrames >= 3) limit = 880
    resize(canvas, limit)
    const aspect = canvas.width / canvas.height
    const width = aspect < 1.24 ? 1000 : 1920
    const height = width / aspect
    if (data.kind === 'verdict') stage(r, seconds, data, width, height)
    else mini(r, data.kind, seconds, width, height)
  }
  return { draw, dispose: r.dispose }
}
