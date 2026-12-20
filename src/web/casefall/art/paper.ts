import type { Motion } from '../model.ts'
import type { Renderer } from './draw.ts'
import { trialText } from '../../trial-text.ts'

export type Review = Extract<Motion, { kind: 'verdict' }>
type Portraits = Record<'marat' | 'timur' | 'witness' | 'paper', HTMLImageElement>
const ink = '#30251f', wine = '#87291e', blue = '#183851', old = '#745740', gold = '#d9ac64'
export function rng(seed: number) {
  return () => ((seed = Math.imul(seed, 1664525) + 1013904223 | 0) >>> 0) / 4294967296
}
function sheet(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw Error('Canvas 2D unavailable')
  return ctx
}
function str(
  c: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  font: string,
  color = ink,
  align: CanvasTextAlign = 'center',
  max = 999,
  ls = 0,
) {
  c.font = font
  c.fillStyle = color
  c.textAlign = align
  c.letterSpacing = ls + 'px'
  c.fillText(s, x, y, max)
  c.letterSpacing = '0px'
}
function line(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  X: number,
  Y: number,
  col: string | CanvasGradient,
  width = 2,
) {
  c.beginPath()
  c.moveTo(x, y)
  c.lineTo(X, Y)
  c.strokeStyle = col
  c.lineWidth = width
  c.stroke()
}
function rect(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  col: string | CanvasGradient,
  width = 2,
) {
  c.strokeStyle = col
  c.lineWidth = width
  c.strokeRect(x, y, w, h)
}
function fill(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  col: string | CanvasGradient,
) {
  c.fillStyle = col
  c.fillRect(x, y, w, h)
}
function gradient(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, ...colors: string[]) {
  const g = c.createLinearGradient(x, y, x + w, y + h)
  colors.forEach((s, i) => g.addColorStop(i / (colors.length - 1), s))
  return g
}
function path(c: CanvasRenderingContext2D, d: string, col: string | CanvasGradient, n = 3, solid = false) {
  const p = new Path2D(d)
  if (solid) {
    c.fillStyle = col
    c.fill(p)
  } else {
    c.strokeStyle = col
    c.lineWidth = n
    c.stroke(p)
  }
}
function ring(c: CanvasRenderingContext2D, x: number, y: number, r: number, col: string | CanvasGradient, w = 1.5) {
  c.beginPath()
  c.arc(x, y, r, 0, Math.PI * 2)
  c.strokeStyle = col
  c.lineWidth = w
  c.stroke()
}
function disc(c: CanvasRenderingContext2D, x: number, y: number, r: number, col: string | CanvasGradient) {
  c.beginPath()
  c.arc(x, y, r, 0, Math.PI * 2)
  c.fillStyle = col
  c.fill()
}
function star(c: CanvasRenderingContext2D, x: number, y: number, r: number, col: string | CanvasGradient, n = 8) {
  c.beginPath()
  for (let i = 0; i < n * 2; i++) {
    const a = Math.PI * i / n, k = i % 2 ? r * .38 : r
    c.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k)
  }
  c.closePath()
  c.fillStyle = col
  c.fill()
}
function justice(c: CanvasRenderingContext2D, x: number, y: number, scale: number, col: string | CanvasGradient) {
  c.save()
  c.translate(x, y)
  c.scale(scale, scale)
  c.lineJoin = 'round'
  c.lineCap = 'round'
  path(
    c,
    'M-56 49H56M-46 42H46M-32 36H32M0 -48V35M-80 -16Q-61 -37 -42 -29Q-20 -19 0 -32Q20 -19 42 -29Q61 -37 80 -16',
    col,
    5,
  )
  path(c, 'M-10 33L0 -23L10 33Z', col, 1, true)
  star(c, 0, -48, 13, col, 6)
  for (const sign of [-1, 1]) {
    c.save()
    c.scale(sign, 1)
    path(c, 'M32 14L61 -24L90 14M61 -24V14M35 15Q61 44 87 15M56 31h10', col, 3)
    path(c, 'M29 11H93Q61 43 29 11Z', col, 1, true)
    path(c, 'M15 28Q37 33 45 45M17 24Q21 17 16 12Q12 19 17 24M29 31Q34 23 27 17Q25 25 29 31', col, 2)
    c.restore()
  }
  c.restore()
}
function emblem(c: CanvasRenderingContext2D, x: number, y: number, s: number, col: string | CanvasGradient) {
  c.save()
  c.translate(x, y)
  c.scale(s, s)
  ring(c, 0, 0, 87, col, 2)
  ring(c, 0, 0, 81, col, 1.5)
  for (let n = 0; n < 64; n++) {
    c.rotate(Math.PI / 32)
    line(c, 0, -92, 0, n % 4 ? -98 : -104, col, n % 4 ? 1.5 : 3)
  }
  justice(c, 0, 0, .78, col)
  c.restore()
}
function flourish(c: CanvasRenderingContext2D, x: number, y: number, w: number, col: string | CanvasGradient) {
  line(c, x - w / 2, y, x - 24, y, col, 2)
  line(c, x + 24, y, x + w / 2, y, col, 2)
  star(c, x, y, 14, col, 4)
  for (const sign of [-1, 1]) {
    disc(c, x + sign * 23, y, 3.3, col)
    disc(c, x + sign * w / 2, y, 3.2, col)
  }
}
function clip(c: CanvasRenderingContext2D, x: number, y: number, size: number) {
  c.save()
  c.translate(x, y)
  c.scale(size, size)
  c.rotate(-.13)
  c.lineCap = 'round'
  const p = 'M1 37V128C1 168 57 168 57 122V21C57 -8 13 -12 13 22V119C13 143 43 143 43 120V47'
  c.shadowColor = '#33170998'
  c.shadowBlur = 9
  c.shadowOffsetY = 8
  c.shadowOffsetX = 5
  path(c, p, '#462916', 10)
  c.shadowColor = 'transparent'
  path(c, p, gradient(c, 0, 0, 70, 70, '#976138', '#ffda89', '#603417', '#c58038', '#f5db96', '#5e381b'), 6)
  c.translate(-1.7, -1.6)
  path(c, p, '#fff7c088', 2)
  c.restore()
}
function age(c: CanvasRenderingContext2D, w: number, h: number, seed: number, opacity = 1) {
  const rnd = rng(86 + seed)
  c.save()
  c.globalAlpha = opacity
  for (let i = 0; i < 900; i++) {
    const x = rnd() * w, y = rnd() * h
    line(c, x, y, x + 12 * rnd(), y + rnd() * 4 - 1, '#44260914', rnd() * 1.5)
  }
  for (let i = 0; i < 46; i++) {
    const x = i % 2 ? rnd() * w : (i % 4 === 0 ? w - rnd() * 22 : rnd() * 22),
      y = i % 2 ? (i % 4 === 1 ? h - rnd() * 27 : rnd() * 25) : rnd() * h
    disc(c, x, y, rnd() * 4, '#9845141f')
  }
  c.restore()
}
function base(c: CanvasRenderingContext2D, img: HTMLImageElement, seed: number, shade = '#b17a3114') {
  const w = c.canvas.width, h = c.canvas.height
  c.save()
  if (seed % 2) {
    c.translate(w, 0)
    c.scale(-1, 1)
  }
  if (seed % 3) {
    c.translate(0, h)
    c.scale(1, -1)
  }
  c.drawImage(img, 0, 0, w, h)
  c.restore()
  fill(c, 0, 0, w, h, shade)
  fill(c, 0, 0, w, h, gradient(c, 0, 0, w * .15, 0, '#703f1e36', '#af7d3615', '#ffffff00'))
  fill(c, 0, 0, w, h, gradient(c, 0, h, 0, -h * .08, '#5f401e34', '#ffffff00'))
  age(c, w, h, seed)
  rect(c, 1, 1, w - 2, h - 2, '#6648305e', 3)
}
function corner(c: CanvasRenderingContext2D, w: number, h: number, r: number) {
  c.save()
  c.translate(w, h)
  c.globalCompositeOperation = 'destination-out'
  path(c, 'M-' + r + ' 0L0 -' + r + 'L4 4Z', '#000', 1, true)
  c.globalCompositeOperation = 'source-over'
  c.shadowColor = '#351909a0'
  c.shadowOffsetX = -4
  c.shadowOffsetY = -2
  c.shadowBlur = 11
  const p = 'M-' + r + ' 0Q-' + (r * .66) + ' -' + (r * .53) + ' -' + (r * .82) + ' -' + (r * .93) + 'L0 -' + r +
    'Z'
  path(c, p, gradient(c, -r, -r, r * .55, r * .68, '#edd6aa', '#fff4cd', '#c8ad84', '#94775a'), 2, true)
  c.restore()
}
function ruled(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  count: number,
  seed: number,
  col = '#5c453c88',
) {
  const rnd = rng(seed)
  for (let j = 0; j < count; j++) {
    let start = x, edge = x + w * (j === count - 1 ? .58 : 1)
    while (start < edge - 15) {
      const k = Math.min(edge - start, 15 + rnd() * 70)
      for (let i = 0; i < k; i += 2.3) {
        line(c, start + i, y + j * 22, start + i + .5, y + j * 22 - 4 - rnd() * 9, col, rnd() * 2.5)
      }
      start += k + 7 + rnd() * 7
    }
  }
}
function autograph(c: CanvasRenderingContext2D, x: number, y: number, s: number, col = blue) {
  c.save()
  c.translate(x, y)
  c.scale(s, s)
  c.rotate(-.11)
  c.lineJoin = 'round'
  c.lineCap = 'round'
  path(
    c,
    'M0 64Q92 -35 86 13Q85 27 24 86Q55 42 133 -5Q97 69 69 97Q52 100 116 37Q139 17 138 31Q127 51 101 64Q150 33 146 52Q144 67 166 42L158 62L178 38C199 57 229 32 206 3C198 -16 164 13 191 64C211 102 249 5 192 58C163 85 230 51 246 36L232 54Q243 59 265 43Q271 55 320 36',
    col,
    3.4,
  )
  path(c, 'M5 86Q149 66 331 69M53 77Q114 68 157 72', col, 2)
  c.restore()
}
function tilt(c: CanvasRenderingContext2D, x: number, y: number, a: number, fn: () => void) {
  c.save()
  c.translate(x, y)
  c.rotate(a)
  fn()
  c.restore()
}
function printPhoto(c: CanvasRenderingContext2D, img: HTMLImageElement, i: number) {
  const w = 315, h = 339, isW = i === 3
  tilt(c, 74, 271, [-.094, .045, -.04, -.06][i], () => {
    c.shadowBlur = 14
    c.shadowOffsetX = 8
    c.shadowOffsetY = 11
    c.shadowColor = '#28150cbf'
    fill(c, 0, 0, w, h, '#fff4d7')
    c.shadowColor = 'transparent'
    c.save()
    c.beginPath()
    c.rect(11, 11, w - 22, h - 26)
    c.clip()
    c.filter = 'saturate(0.54) sepia(.28) contrast(1.08)'
    const sw = img.width * (isW ? .396 : .71), sh = sw * (h - 26) / (w - 22)
    c.drawImage(
      img,
      img.width * (isW ? .499 : .11),
      img.height * (isW ? .005 : .015),
      sw,
      sh,
      11,
      11,
      w - 22,
      h - 26,
    )
    c.restore()
    rect(c, 10, 10, w - 20, h - 24, '#52312378', 2)
    clip(c, 36, -10, .67)
  })
}
function charge(images: Portraits, i: number, ru: boolean, data: Review) {
  const c = sheet(800, 1024),
    names = ru ? ['Марат', 'Тимур', 'Выписка', 'Дамир'] : ['Marat', 'Timur', 'Statement', 'Damir']
  base(c, images.paper, i, ['#b0702721', '#a4824620', '#8c937428', '#9661251c'][i])
  const name = ru
    ? ['Мошенничество', 'Мошенничество', 'Отмывание', 'Сговор'][i]
    : ['Fraud', 'Fraud', 'Money laundering', 'Conspiracy'][i]
  const sub = ru
    ? ['ЭПИЗОД  I', 'ЭПИЗОД  II', 'ДВИЖЕНИЕ СРЕДСТВ', 'ПОКАЗАНИЯ'][i]
    : ['COUNT  I', 'COUNT  II', 'FLOW OF FUNDS', 'TESTIMONY'][i]
  line(c, 54, 98, 742, 98, old, 2)
  str(c, sub, 60, 76, '33px Text', wine, 'left', 560, 3)
  str(c, '0' + (i + 1), 738, 80, '500 51px Literata', old, 'right')
  str(c, name, 400, 191, '600 70px Literata', ink, 'center', 695, -1.4)
  line(c, 54, 225, 742, 225, old, 1.6)
  if (i !== 2) printPhoto(c, i === 0 ? images.marat : i === 1 ? images.timur : images.witness, i)
  else {
    tilt(c, 62, 268, -.069, () => {
      c.shadowColor = '#4827148a'
      c.shadowBlur = 10
      c.shadowOffsetY = 8
      fill(c, 0, 0, 315, 340, '#c8c6af')
      c.shadowColor = 'transparent'
      for (let y = 43; y < 335; y += 37) line(c, 7, y, 308, y, '#6b858880')
      for (let x of [46, 211]) line(c, x, 25, x, 320, '#80694b66')
      str(c, ru ? 'СЧЁТ' : 'ACCOUNT', 164, 35, '21px Text', old, 'center', 250, 3)
      for (let j = 0; j < 6; j++) {
        str(c, '0' + (1 + j), 28, 75 + j * 37, '19px Text', blue)
        ruled(c, 65, 70 + j * 37, 223, 1, 1 + j * 18)
      }
      c.strokeStyle = wine
      c.lineWidth = 4
      c.beginPath()
      c.ellipse(168, 184, 128, 32, -.05, 0, 7)
      c.stroke()
      clip(c, 45, -12, .68)
    })
  }
  str(c, names[i], 560, 343, '74px Marck', blue, 'center', 305)
  if (i < 2) {
    line(c, 412, 368, 715, 368, old, 1.7)
    str(c, ru ? 'КВИТАНЦИЯ' : 'RECEIPT', 562, 419, '28px Text', old, 'center', 300, 3)
    str(c, data.days[i], 562, 470, '32px Literata', ink)
    str(c, data.amounts[i], 562, 542, '500 43px Literata', ink, 'center', 293)
    line(c, 429, 560, 694, 558, blue, 3)
  } else {
    ruled(c, 425, 403, 302, 4, 92)
    if (i === 3) str(c, ru ? 'Свидетель' : 'Witness', 562, 550, '51px Marck', blue, 'center', 298)
    else str(c, ru ? 'След денег' : 'Money trail', 564, 550, '47px Marck', blue, 'center', 280)
  }
  line(c, 60, 645, 740, 645, '#88613286', 1.6)
  str(c, ru ? 'МАТЕРИАЛЫ ДЕЛА' : 'CASE FILE', 61, 713, '29px Text', old, 'left', 396, 3)
  str(c, (ru ? 'ЛИСТ  ' : 'PAGE  ') + '0' + (i + 1), 740, 713, '27px Text', old, 'right', 255, 3)
  line(c, 60, 752, 740, 752, old, 1)
  if (i === 0 || i === 3) {
    c.save()
    c.translate(800, 0)
    c.scale(-1, 1)
    corner(c, 800, 1024, i === 0 ? 35 : 56)
    c.restore()
  } else if (i === 2) corner(c, 800, 1024, 76)
  return c.canvas
}
function result(ru: boolean, info: Review['charges'][number], i: number) {
  const c = sheet(800, 1024)
  const col = info.status === 'proven' ? wine : blue
  const tag = trialText[ru ? 'ru' : 'en'].status
  tilt(c, 399, 863, i % 2 ? -.042 : .023, () => {
    rect(c, -320, -64, 640, 128, col, 6)
    rect(c, -310, -54, 620, 108, col, 1.7)
    str(c, tag[info.status].toUpperCase(), 0, 23, '65px Text', col, 'center', 576, 4)
  })
  return c.canvas
}
function cover(images: Portraits, ru: boolean, inner: boolean) {
  const c = sheet(960, 1140)
  base(c, images.paper, 5)
  c.globalCompositeOperation = 'multiply'
  fill(
    c,
    0,
    0,
    960,
    1140,
    gradient(
      c,
      0,
      0,
      960,
      1140,
      ...(inner ? ['#a6754f', '#d9a972', '#ae8159'] : ['#994a32', '#7b3021', '#71281c', '#923721', '#662117']),
    ),
  )
  c.globalCompositeOperation = 'source-over'
  const rnd = rng(677)
  for (let j = 0; j < 15000; j++) {
    const x = rnd() * 960, y = rnd() * 1140
    line(c, x, y, x + 1 + rnd() * 10, y + 2, rnd() > .5 ? '#ffca7424' : '#270c082b', .92)
  }
  if (inner) {
    c.translate(960, 0)
    c.scale(-1, 1)
    fill(c, 0, 0, 960, 1140, '#42211231')
    rect(c, 36, 33, 888, 1074, '#714529b0')
    for (let i = 0; i < 14; i++) line(c, 99, 266 + i * 50, 876, 266 + i * 50, '#47241355', 1.4)
    str(c, ru ? 'ОПИСЬ' : 'INDEX', 480, 181, '52px Literata', '#613617', 'center', 560, 7)
    const items = ru ? ['Платежи', 'Выписка', 'Показания'] : ['Payments', 'Statement', 'Testimony']
    items.forEach((v, i) => str(c, v, 155, 305 + i * 50, '39px Marck', '#552e1d', 'left', 475))
  } else {
    for (let w of [37, 48, 68]) rect(c, w + 60, w, 960 - 2 * w - 60, 1140 - 2 * w, '#dfae6d8a', w === 37 ? 5 : 2)
    emblem(c, 517, 346, 1.3, gold)
    str(c, ru ? 'УГОЛОВНОЕ' : 'CRIMINAL', 517, 590, '600 66px Literata', gold, 'center', 663, 9)
    str(c, ru ? 'ДЕЛО' : 'CASE FILE', 517, 739, '500 123px Literata', '#f8db94', 'center', 650, 12)
    flourish(c, 517, 828, 463, gold)
    str(c, ru ? 'АСТАНА' : 'ASTANA', 517, 994, '32px Text', gold, 'center', 580, 9)
  }
  for (let x of [0, 59, 70, 79]) {
    fill(c, x, 0, x === 0 ? 60 : 7, 1140, gradient(c, x, 0, 9, 0, '#301a13a8', '#ffdf9e34', '#120907a4'))
  }
  c.setLineDash([10, 9])
  line(c, 16, 0, 16, 1140, '#e7c490ab', 3)
  c.setLineDash([])
  for (let y of [315, 793]) {
    const b = gradient(c, 0, y - 23, 0, 52, '#fff1b1', '#94552f', '#643618', '#edc176')
    disc(c, 42, y, 23, b)
    disc(c, 42, y, 13, '#301a11')
  }
  line(c, 42, 315, 39, 793, '#321709', 10)
  line(c, 39, 316, 37, 791, '#dbc699', 6)
  for (const y of [0, 1140]) {
    tilt(c, 960, y, y ? Math.PI / 2 : 0, () => {
      path(
        c,
        'M0 0H-112Q-97 26 -72 21L-21 72Q-26 97 0 112Z',
        gradient(c, -70, 0, 50, 70, '#9b6238', '#f6cb84', '#654428', '#f7ce86'),
        1,
        true,
      )
      disc(c, -18, 18, 6, '#422411')
      disc(c, -20, 16, 3, '#ffe0a3')
    })
  }
  return c.canvas
}
function circleText(c: CanvasRenderingContext2D, word: string, r: number, angle: number, spread: number, dir = 1) {
  const chars = Array.from(word)
  chars.forEach((s, i) => {
    const a = angle + dir * (i / (chars.length - 1) - .5) * spread
    c.save()
    c.rotate(a)
    c.translate(0, -r)
    if (dir < 0) c.rotate(Math.PI)
    str(c, s, 0, 0, '600 32px Literata', '#842017')
    c.restore()
  })
}
function sealArt(ru: boolean) {
  const c = sheet(500, 500), col = '#842017'
  c.translate(250, 250)
  for (const [r, w] of [[224, 8], [211, 2.8], [154, 4], [146, 1.7]]) ring(c, 0, 0, r, col, w)
  for (let i = 0; i < 80; i++) {
    c.rotate(Math.PI / 40)
    line(c, 0, -190, 0, -203, col, 1.6)
  }
  circleText(c, ru ? 'СУД  •  АСТАНА' : 'COURT  •  ASTANA', 166, 0, 2.53)
  circleText(c, ru ? 'ПРИГОВОР' : 'VERDICT', 192, Math.PI, 1.86, -1)
  star(c, -180, 36, 18, col)
  star(c, 180, 36, 18, col)
  justice(c, 0, 0, 1.37, col)
  star(c, 0, 101, 15, col)
  const rnd = rng(691)
  c.globalCompositeOperation = 'destination-out'
  for (let i = 0; i < 12600; i++) {
    let x = 500 * rnd() - 250, y = 500 * rnd() - 250
    fill(c, x, y, rnd() * 5, rnd() * 2.6, 'rgba(0,0,0,' + (.1 + .87 * rnd()) + ')')
  }
  return c.canvas
}
function finalDoc(images: Portraits, ru: boolean) {
  const c = sheet(960, 1090)
  base(c, images.paper, 2, '#d8a95624')
  rect(c, 34, 33, 892, 1023, '#906539ad', 2)
  rect(c, 43, 42, 874, 1005, '#976c3a84', 1.5)
  for (const x of [43, 917]) for (const y of [42, 1047]) star(c, x, y, 15, old, 4)
  emblem(c, 480, 164, .86, ink)
  for (let v of [-1, 1]) {
    const x = 480 + v * 251
    str(c, v < 0 ? (ru ? 'АСТАНА' : 'ASTANA') : (ru ? 'СУД' : 'COURT'), x, 164, '29px Text', old, 'center', 222, 5)
    line(c, x - 103, 188, x + 103, 188, old, 1.4)
  }
  str(c, ru ? 'Приговор' : 'Verdict', 480, 385, '162px Marck', ink, 'center', 753)
  flourish(c, 480, 436, 710, old)
  str(c, ru ? 'С Р О К' : 'S E N T E N C E', 480, 513, '35px Text', old, 'center', 590, 5)
  line(c, 125, 752, 835, 752, '#775533a6', 2)
  str(c, ru ? 'Судья' : 'Judge', 124, 897, '35px Literata', ink, 'left', 210)
  line(c, 120, 944, 554, 944, old, 1.8)
  autograph(c, 231, 856, .97)
  corner(c, 960, 1090, 100)
  return c.canvas
}
function numberArt(n: number, ru: boolean) {
  let c = sheet(960, 1090)
  str(
    c,
    trialText[ru ? 'ru' : 'en'].years(n),
    480,
    694,
    '600 194px Literata',
    n === 0 ? '#244a47' : '#351e19',
    'center',
    747,
    -6,
  )
  const rnd = rng(796)
  c.globalCompositeOperation = 'destination-out'
  for (let i = 0; i < 2900; i++) fill(c, rnd() * 960, 530 + rnd() * 181, rnd() * 2.8, rnd() * 2, '#32161266')
  return c.canvas
}
function evidence(images: Portraits, ru: boolean, k: number, data: Review) {
  const c = sheet(500, 772)
  base(c, images.paper, k, k === 2 ? '#80989940' : '#dfb44712')
  c.setLineDash([13, 10])
  line(c, 24, 64, 476, 64, old, 2)
  line(c, 24, 693, 476, 693, old, 2)
  c.setLineDash([])
  str(
    c,
    k === 2 ? (ru ? 'КЛЮЧ ПРОСМОТРА' : 'VIEWING KEY') : (ru ? 'КВИТАНЦИЯ' : 'RECEIPT'),
    250,
    140,
    '44px Text',
    ink,
    'center',
    435,
    4,
  )
  str(
    c,
    k === 2 ? keyName(ru, data) : k === 0 ? (ru ? 'Марат' : 'Marat') : (ru ? 'Тимур' : 'Timur'),
    250,
    247,
    '64px Marck',
    blue,
    'center',
    412,
  )
  line(c, 42, 276, 455, 276, old, 1.7)
  if (k === 2) {
    if (data.previous) {
      str(c, ru ? 'Прежний счёт' : 'Previous account', 250, 350, '43px Literata', ink, 'center', 416)
    }
    for (let j = data.previous ? 1 : 0; j < 4; j++) line(c, 47, 338 + 48 * j, 456, 338 + 48 * j, '#68574187', 1.4)
  } else {
    str(c, data.days[k], 250, 353, '42px Literata', ink)
    str(c, data.amounts[k], 250, 472, '600 67px Literata', ink, 'center', 416)
  }
  for (let j = 0; j < 3; j++) line(c, 46, 549 + 39 * j, 453, 549 + 39 * j, '#76543e86', 1)
  corner(c, 500, 772, 51)
  return c.canvas
}
function cross(i: number, ru: boolean) {
  const c = sheet(800, 1024), rnd = rng(i + 67)
  for (let j = 0; j < 14; j++) {
    const y = 194 + rnd() * 12
    path(
      c,
      'M44 ' + y + ' Q160 ' + (y - 15 + rnd() * 18) + ' 390 ' + (y - 20) + ' T756 ' + (y - 27 + rnd() * 16),
      '#98211277',
      1 + rnd() * 3.2,
    )
  }
  path(c, 'M66 167 Q385 199 700 151', '#772216af', 3)
  fill(c, 41, 662, 718, 78, '#f1dfc1')
  tilt(
    c,
    400,
    714,
    -.034,
    () => str(c, ru ? 'Защита оспорила' : 'Challenged by defense', 0, 1, '62px Marck', '#8b201c', 'center', 681),
  )
  for (let j = 0; j < 47; j++) disc(c, 64 + rnd() * 632, 115 + rnd() * 105, rnd() * 2.25, '#7c1c14b7')
  return c.canvas
}

export function keyName(ru: boolean, data: Pick<Review, 'key'>) {
  switch (data.key) {
    case 'incoming':
      return ru ? 'Только входящие' : 'Incoming only'
    case 'full':
      return ru ? 'Полный просмотр' : 'Full viewing key'
    case 'refuse':
      throw Error('There is no viewing key')
  }
}
export function artwork(R: Renderer, images: Portraits, ru: boolean, data: Review) {
  const texture = R.texture
  for (const [i, item] of data.charges.entries()) {
    texture('page' + i, charge(images, i, ru, data))
    texture('result' + i, result(ru, item, i))
    if (item.struck) texture('cross' + i, cross(i, ru))
  }
  texture('judgment', finalDoc(images, ru))
  texture('term', numberArt(data.years, ru))
  if (data.years === 0) return
  for (let i = 0; i < (data.key === 'refuse' ? 2 : 3); i++) texture('stub' + i, evidence(images, ru, i, data))
  texture('case', cover(images, ru, false))
  texture('lining', cover(images, ru, true))
  texture('seal', sealArt(ru))
  inserts(R, images.paper, ru)
  const blob = sheet(256, 256)
  let g = blob.createRadialGradient(128, 128, 6, 128, 128, 128)
  g.addColorStop(0, '#080308e3')
  g.addColorStop(.76, '#08030ac0')
  g.addColorStop(1, '#08030a00')
  fill(blob, 0, 0, 256, 256, g)
  texture('blob', blob.canvas)
}

export function inserts(R: Renderer, paper: HTMLImageElement, ru: boolean) {
  const texture = R.texture
  const edge = sheet(512, 512)
  base(edge, paper, 4, '#ab682932')
  const r = rng(334)
  for (let i = 0; i < 512; i += 1 + r() * 3) line(edge, 0, i, 512, i, 'rgba(65,37,13,' + r() * .45 + ')', 1.25)
  texture('edge', edge.canvas)
  const plain = sheet(512, 664)
  base(plain, paper, 7)
  rect(plain, 30, 29, 452, 601, '#8356309b', 1.4)
  str(plain, ru ? 'Материалы дела' : 'Case record', 256, 99, '500 34px Literata', ink, 'center', 382)
  const subjects = ru
    ? ['I    Марат', 'II   Тимур', 'III  Движение средств', 'IV  Показания Дамира']
    : ['I    Marat', 'II   Timur', 'III  Flow of funds', 'IV  Damir’s testimony']
  subjects.forEach((name, i) => str(plain, name, 59, 211 + i * 70, '26px Literata', old, 'left', 395))
  for (let i = 0; i < 7; i++) line(plain, 48, 157 + i * 70, 465, 157 + i * 70, '#98583095', 1.5)
  texture('insert', plain.canvas)
}
export { base, blue, clip, corner, disc, fill, ink, line, old, path, sheet, str, tilt, wine }
