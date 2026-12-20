import type { Motion, Slip } from '../model.ts'
import type { Renderer } from './draw.ts'
import {
  base,
  blue,
  clip,
  corner,
  disc,
  fill,
  ink,
  inserts,
  keyName,
  line,
  old,
  path,
  rng,
  sheet,
  str,
  tilt,
  wine,
} from './paper.ts'

type Statement = Extract<Motion, { kind: 'ink' }>
type Miniature = Exclude<Motion, { kind: 'verdict' }>

const clamp = (n: number) => Math.min(1, Math.max(0, n))
function ease(t: number, start: number, end: number) {
  const u = clamp((t - start) / (end - start))
  return u * u * (3 - 2 * u)
}
const mix = (a: number, b: number, u: number) => a + (b - a) * u

// Keep the two receipts in the order the player selected them.
const slipW = 860, slipH = 735
function receipt(paper: HTMLImageElement, ru: boolean, i: number, slip: Slip) {
  const c = sheet(slipW, slipH)
  base(c, paper, 31 + i, i ? '#b9a88320' : '#b4772819')
  c.save()
  c.globalCompositeOperation = 'destination-out'
  for (let x = 5; x < slipW; x += 12) {
    disc(c, x, 0, 3.5, 'black')
    disc(c, x, slipH, 4, 'black')
  }
  c.restore()
  const label = (s: string, x: number, y: number, align: CanvasTextAlign = 'left') =>
    str(c, s, x, y, '32px Text', old, align, 310, 2.5)
  str(c, ru ? 'КВИТАНЦИЯ' : 'RECEIPT', 67, 98, '39px Text', wine, 'left', 500, 5)
  str(c, slip.serial, 789, 103, '500 53px Literata', ink, 'right')
  line(c, 65, 126, 795, 126, old, 3)
  line(c, 65, 135, 795, 135, old, 1)
  str(c, ru ? 'Марат' : 'Marat', 79, 243, '92px Marck', blue, 'left', 310)
  str(c, slip.day, 778, 228, '500 55px Literata', ink, 'right', 426)
  c.setLineDash([13, 10])
  line(c, 65, 290, 795, 290, '#82654dba', 2)
  c.setLineDash([])
  label(ru ? 'ПОЛУЧАТЕЛЬ' : 'RECIPIENT', 82, 363)
  label(ru ? 'СУММА' : 'AMOUNT', 778, 363, 'right')
  str(c, slip.to, 85, 485, '600 107px Literata', ink, 'left', 260)
  str(c, slip.amount, 774, 485, '600 95px Literata', ink, 'right', 460)
  line(c, 65, 582, 795, 582, old, 1.8)
  label((ru ? 'С АДРЕСА  ' : 'FROM  ') + slip.from, 76, 660)
  str(c, slip.time, 780, 660, '35px Text', old, 'right', 310, 2)
  corner(c, slipW, slipH, i ? 32 : 50)
  return c.canvas
}

// One graphite line beneath both repeated fields per slip. The tip follows this same guide.
function strokeY(i: number, u: number) {
  return 521 + (i ? -4 : 3) * u + 4.6 * Math.sin(4.9 * u + i) - 1.3 * Math.sin(14 * u) + .68 * Math.sin(23 * u + i)
}
function graphite(i: number) {
  const c = sheet(slipW, slipH), rand = rng(405 + i)
  for (let j = 0; j < 17; j++) {
    c.beginPath()
    const bias = (rand() - .5) * 9
    for (let k = 0; k <= 160; k++) {
      const u = k / 160
      const x = 77 + u * 703, y = strokeY(i, u) + bias * (.35 + .63 * Math.sin(u * 3.14)) + (rand() - .5) * 2.2
      if (k === 0) c.moveTo(x, y)
      else c.lineTo(x, y)
    }
    c.strokeStyle = j < 6 ? '#20293375' : '#41434b44'
    c.lineWidth = .65 + rand() * 1.45
    c.stroke()
  }
  for (let k = 0; k < 350; k++) {
    const u = rand()
    disc(c, 77 + u * 703, strokeY(i, u) + (rand() - .5) * 12, rand() * 1.6, '#24263176')
  }
  return c.canvas
}
function pencil(shadow: boolean) {
  const c = sheet(1920, 128), rand = rng(799)
  c.translate(0, 64)
  const shaft = 'M121 -29H1920V29H121L27 7L0 0L27 -7Z'
  if (shadow) {
    c.filter = 'blur(8px)'
    path(c, shaft, '#1d0d08bd', 1, true)
    return c.canvas
  }
  const grad = (y: number, h: number, colors: string[]) => {
    const g = c.createLinearGradient(0, y, 0, y + h)
    for (const [n, col] of colors.entries()) g.addColorStop(n / (colors.length - 1), col)
    return g
  }
  // Sharpened wood, graphite, then the flats of the dark enamel barrel.
  path(c, shaft, grad(-29, 58, ['#754026', '#f0c88b', '#f1c57f', '#cd8a51', '#80502d', '#412515']), 1, true)
  for (let j = 0; j < 56; j++) {
    const y = rand() * 46 - 23
    line(c, 33 + Math.abs(y) * 3, y * .69, 144, y, '#72452859', .3 + rand())
  }
  path(c, 'M0 0L29 -7Q23 -2 31 6.8Z', '#1a1b22', 1, true)
  line(c, 5, -.7, 27, -4, '#8e9395d1', 1.3)
  path(
    c,
    'M112 -29H1920V29H114Q144 24 120 14Q141 5 117 -7Q137 -19 112 -29Z',
    grad(-29, 58, ['#150e12', '#304255', '#233241', '#111d26', '#080d13']),
    1,
    true,
  )
  path(c, 'M118 -21L1920 -22V-10L118 -8Q129 -14 118 -21Z', '#465563', 1, true)
  line(c, 123, -20, 1920, -21, '#c5b89f88', 2)
  line(c, 125, 13, 1920, 12, '#090e11', 2.4)
  line(c, 123, -27, 1920, -27, '#ebbd70bb', 1)
  for (let k = 0; k < 210; k++) {
    const x = 126 + rand() * 1700, y = -27 + 54 * rand()
    line(c, x, y, x + rand() * 85, y - .7, rand() > .55 ? '#09131c57' : '#f2bf7536', .5 + 1.1 * rand())
  }
  return c.canvas
}

const docW = 1100, docH = 880
function statement(paper: HTMLImageElement, ru: boolean, data: Statement) {
  const c = sheet(docW, docH)
  base(c, paper, 27, '#b68e4b19')
  const side = 89
  str(c, ru ? 'Выписка' : 'Statement', side, 142, '600 86px Literata', ink, 'left', 480, -2)
  str(c, ru ? 'КЛЮЧ ПРОСМОТРА' : 'VIEWING KEY', 1012, 91, '33px Text', old, 'right', 397, 3)
  str(c, keyName(ru, data), 1012, 145, '43px Literata', blue, 'right', 435)
  line(c, side, 195, 1012, 195, old, 3)
  line(c, side, 204, 1012, 204, old, 1)
  str(
    c,
    data.previous ? (ru ? 'На прежний счёт' : 'To my previous account') : (ru ? 'На мой счёт' : 'To my account'),
    side,
    309,
    '48px Literata',
    ink,
    'left',
    430,
  )
  str(c, data.amount, 1011, 313, '600 68px Literata', ink, 'right', 449)
  line(c, side, 362, 1012, 362, '#76594589', 2)
  str(c, ru ? 'ЗАПИСКА К ПЛАТЕЖУ' : 'MEMO  ·  TRANSLATION', side, 445, '32px Text', wine, 'left', 880, 3)
  for (const y of [575, 693, 787]) line(c, side, y, 1012, y, '#7a756f62', 1.8)
  line(c, 55, 34, 55, 841, '#a74a374a', 2)
  clip(c, 552, 3, .65)
  corner(c, docW, docH, 68)
  return c.canvas
}

function inkLayer(text: string, index: number, halo: boolean) {
  const c = sheet(docW, docH)
  const rand = rng(291 + index)
  if (halo) c.filter = 'blur(3px)'
  tilt(c, 101, 558 + index * 118, index ? .004 : -.008, () => {
    str(c, text, 0, 0, '72px Marck', halo ? '#3458799b' : '#172f49', 'left', 896)
  })
  if (!halo) {
    c.globalCompositeOperation = 'destination-out'
    for (let j = 0; j < 4400; j++) {
      fill(c, 92 + rand() * 916, 475 + index * 118 + rand() * 103, rand() * 2.1, 1, '#0006')
    }
  }
  return c.canvas
}

export function miniArt(
  R: Renderer,
  paper: HTMLImageElement,
  ru: boolean,
  data: Exclude<Miniature, { kind: 'glass' }>,
) {
  if (data.kind === 'underline') {
    for (const [i, slip] of data.receipts.entries()) {
      R.texture('receipt' + i, receipt(paper, ru, i, slip))
      R.texture('mark' + i, graphite(i))
    }
    R.texture('nib', pencil(false))
    R.texture('nibShadow', pencil(true))
  } else {
    inserts(R, paper, ru)
    R.texture('banknote', statement(paper, ru, data))
    for (const [i, words] of data.lines.entries()) {
      R.texture('note' + i, inkLayer(words, i, false))
      R.texture('capillary' + i, inkLayer(words, i, true))
    }
  }
}

type SlipPose = { x: number; y: number; w: number; h: number; a: number; z: number }
function guide(o: SlipPose, i: number, u: number) {
  const x = ((77 + 703 * u) / slipW - .5) * o.w, y = (strokeY(i, u) / slipH - .5) * o.h
  return {
    x: o.x + x * Math.cos(o.a) - y * Math.sin(o.a),
    y: o.y + x * Math.sin(o.a) + y * Math.cos(o.a),
    z: o.z + 1.6,
  }
}
function drawPencil(
  R: Renderer,
  p: { x: number; y: number; z: number; lift: number },
  size: number,
  a: number,
  tilt: number,
) {
  // The pivot is the lead, not the shaft centre. Project the growing penumbra onto the paper.
  const w = 1920 * size, h = 128 * size
  const X = w * Math.cos(tilt) * Math.cos(a), Y = w * Math.cos(tilt) * Math.sin(a), Z = w * Math.sin(tilt)
  const dx = X + .3 * Z, dy = Y + .68 * Z
  R.sheet('nibShadow', {
    x: p.x + dx / 2 + .3 * p.lift,
    y: p.y + dy / 2 + .68 * p.lift,
    z: p.z - .2,
    a: Math.atan2(dy, dx),
    w: Math.hypot(dx, dy),
    h: h * 1.32,
    corner: 0,
  }, { alpha: .62 / (1 + p.lift * .025) })
  R.sheet('nib', { x: p.x + X / 2, y: p.y + Y / 2, z: p.z + p.lift + Z / 2, w, h, a, ry: tilt, corner: 0 })
}
function underline(R: Renderer, t: number, W: number, H: number) {
  const stack = H > W * 1.13
  const w = stack ? Math.min(.82 * W, .502 * H) : Math.min(.375 * W, .85 * H)
  const h = w * slipH / slipW
  const zoom = 1 + .037 * ease(t, .1, 1.92)
  R.begin(W, H, [zoom, 0, 0, 0], .03)
  R.room('table', t, .085, .035, .22, 0)
  const slips = [], draw = [ease(t, .771, 1.035), ease(t, 1.113, 1.415)]
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1, k = 1 - ease(t, .015 + i * .08, .43 + i * .11)
    const paper = {
      x: W * .5 + (stack ? s * .025 * w : s * w * .543) + s * w * .085 * k,
      y: H * .535 + (stack ? s * h * .552 : s * h * .032) + k * h * .13,
      z: 6 + 32 * k,
      w,
      h,
      a: s * (stack ? .033 : .047) + s * .067 * k,
      corner: .27,
      curl: .014 + .072 * k,
      flap: .028 * k,
      phase: 2 + i,
    }
    R.lay('receipt' + i, paper)
    if (draw[i] > 0) {
      R.sheet('mark' + i, { ...paper, z: paper.z + .6 }, {
        progress: draw[i] === 1 ? 1 : (77 + 703 * draw[i]) / slipW,
      })
    }
    slips.push(paper)
  }
  const approach = ease(t, .24, .771), leave = ease(t, 1.415, 1.99)
  if (!approach || leave === 1) return
  const p = guide(slips[0], 0, draw[0]), q = guide(slips[1], 1, draw[1])
  const crossing = ease(t, 1.035, 1.113)
  const lift = Math.sin(crossing * Math.PI)
  const free = 1 - approach + leave
  const tip = {
    x: mix(p.x, q.x, crossing) + w * (free * .51 + lift * .024),
    y: mix(p.y, q.y, crossing) + H * .89 * free - w * .016 * lift,
    z: mix(p.z, q.z, crossing),
    lift: w * (.067 * free + .044 * lift),
  }
  const u = t < 1.035 ? draw[0] : t < 1.113 ? 1 - crossing : draw[1]
  drawPencil(R, tip, w / 972, 1.05 + .23 * (u - .5) - .18 * free, .36 - .038 * u + .06 * lift)
}
function inkReveal(R: Renderer, t: number, W: number, H: number) {
  const w = Math.min(W * .835, H * 1.004), h = w * docH / docW
  const enter = 1 - ease(t, 0, .61), push = ease(t, .58, 2.55)
  R.begin(W, H, [1 + .046 * push, 0, -h * .041 * push, 0], -.035)
  R.room('table', t, .037, .16, .225, 0)
  const x = W * .5, y = H * .535
  R.lay('insert', { x: x - w * .026, y: y - h * .028, w: w * .994, h: h * 1.004, z: 3, a: .038, corner: .22 }, {
    tint: .88,
  })
  R.lay('edge', { x: x + w * .007, y: y + h * .014, w: w * .985, h, z: 6, a: -.081, corner: .26 }, { tint: .96 })
  const page = {
    x: x + enter * w * .034,
    y: y + enter * h * .14,
    w,
    h,
    z: 9 + enter * 48,
    a: -.036 + enter * .049,
    corner: .4,
    curl: .012 + enter * .056,
    flap: enter * .031,
    phase: 2.7,
  }
  R.lay('banknote', page)
  for (let i = 0; i < 2; i++) {
    const at = .914 + i * .314
    if (t < at) continue
    const u = ease(t, at, at + .45)
    const wet = ease(t, at, at + .075) * (1 - ease(t, at + .36, at + .76))
    const layer = { ...page, z: page.z + .45 }
    R.sheet('capillary' + i, layer, { progress: Math.min(1, u + .094), alpha: .76 * wet, slant: .036 })
    R.sheet('note' + i, layer, { progress: u, slant: .035, tint: .84 + .16 * ease(t, at + .35, at + .75) })
  }
}
function glass(R: Renderer, t: number, W: number, H: number) {
  // Hold on the pencil. The second reflection follows the first knock on the pane.
  const cross = ease(t, .59, 1.91)
  const drift = ease(t, 0, 3)
  const glint = Math.sin(Math.PI * cross)
  const pulse = (at: number) => t > at ? Math.sin(39 * (t - at)) * Math.exp(-12 * (t - at)) : 0
  const tremor = pulse(.76) + .68 * pulse(1.16) + .39 * pulse(1.383)
  const anchor = mix(.762, H > W * 1.2 ? .879 : .807, cross)
  const zoom = 1.028 + .058 * drift + .035 * glint
  R.begin(W, H, [zoom, W * (.012 - .025 * drift) + 1.3 * tremor, H * (.006 - .013 * drift) + .6 * tremor, 0], 0)
  R.room('inside', t, 0, 0, anchor, 2, cross)
}
export function mini(R: Renderer, id: Miniature['kind'], t: number, W: number, H: number) {
  if (id === 'underline') underline(R, t, W, H)
  else if (id === 'ink') inkReveal(R, t, W, H)
  else if (id === 'glass') glass(R, t, W, H)
}
