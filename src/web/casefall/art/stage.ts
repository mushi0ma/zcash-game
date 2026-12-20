import type { Review } from './paper.ts'
import type { PaperPose, Renderer } from './draw.ts'
import { PRINT_AT, SEAL_AT, verdictFrame } from '../lifecycle.ts'
type Charge = Review['charges'][number]
type Layout = ReturnType<typeof dimensions>
type Pivot = { x: number; y: number; a: number }
type Stack = Pivot & { z: number; flapOverPages: PaperPose | null }

const pi = Math.PI
const mix = (a: number, b: number, f: number) => a + (b - a) * f,
  cl = (x: number) => Math.max(0, Math.min(1, x)),
  span = (a: number, b: number, t: number) => cl((t - a) / (b - a)),
  sm = (x: number) => x * x * (3 - 2 * x),
  s = (a: number, b: number, t: number) => sm(span(a, b, t)),
  out = (x: number) => 1 - Math.pow(1 - x, 3)
const spring = (t: number, hz: number, damp: number) => t <= 0 ? 0 : Math.sin(t * hz) * Math.exp(-t * damp)
const shift = (p: Pivot, u: number, v: number) => ({
  x: p.x + Math.cos(p.a) * u - Math.sin(p.a) * v,
  y: p.y + Math.sin(p.a) * u + Math.cos(p.a) * v,
})
function dimensions(W: number, H: number) {
  const portrait = W / H < 1.24
  const w = Math.min(.71 * H, (portrait ? .78 : .35) * W, portrait ? .745 * W : .64 * H)
  return { w, h: w * 1.18, portrait, k: w / 648 }
}
function folder(R: Renderer, t: number, center: Pivot, layout: Layout, proven: number, heavy: boolean): Stack {
  const { w, h, k } = layout
  const u = span(.645, 1.10, t), drop = heavy ? u * u * u : u * u, imp = t - 1.10, bounce = spring(imp, 38, 17)
  const pivot = out(span(1.115, 1.632, t))
  const hinge = pivot * (pi - .032) - .10 * spring(t - 1.632, 38, 18)
  const move = span(.7, 1.1, t), fall = 1 - drop
  const off = fall * (.21 + .71 * (1 - move))
  const elevation = fall * (heavy ? 875 : 722) * k + Math.abs(bounce) * 33
  const x = center.x - (off * 305 + 10 * bounce) * k,
    y = center.y - (off * 380 + 24 * bounce) * k - (1 - s(.615, .928, t)) * (center.y + w * .5)
  const rot = center.a - fall * .36 + .042 * bounce
  const base = {
    x,
    y,
    w,
    h,
    z: elevation,
    a: rot,
    rx: -.31 * fall + .063 * bounce,
    ry: .27 * fall - .05 * bounce,
    corner: 0,
  }
  const depth = [7, 13, 34, 86, 115][proven]
  if (t < .645) return { ...base, z: 0, flapOverPages: null }
  const thickness = k * depth * (1 - .095 * Math.max(0, bounce))
  const alpha = 1
  R.lay('case', base, { shadow: 1, alpha, tint: .66 })
  const packs = [1, 3, 6, 13, 16][proven]
  // Each layer has its own exposed fore-edge, sheet offset and contact shadow.
  for (let j = 0; j < packs; j++) {
    let q = (j + 1) / packs
    let gap = k * (j % 4 * 4.1 - 9 + Math.sin(j * 19) * 4 + Math.sin(j * 11) * 9 * bounce)
    const b = {
      ...base,
      w: w * .949,
      h: h * .962,
      x: x + gap + 11 * k,
      y: y + gap * .54 + (1 - q) * thickness * .46,
      a: rot + .018 * Math.sin(j * 21),
      z: elevation + thickness * q,
    }
    R.sheet(j === packs - 1 ? 'insert' : 'edge', b, {
      alpha,
      tint: j === packs - 1 ? .91 : .64 + q * .21 + (j % 2 ? .115 : 0),
    })
  }
  const cover = { ...base, z: elevation + thickness + 3 * k, hinge }
  const flapOverPages = t > 1.145 && hinge < pi * .5
  // Until the cover clears the spine the opening edge must occlude the reports.
  if (!flapOverPages) {
    R.lay(hinge < pi * .5 ? 'case' : 'lining', cover, { shadow: pivot < .975 ? 1 - .46 * pivot : .86, alpha })
  }
  const top = {
    x: x + 9 * k,
    y: y - 6 * k,
    z: thickness + 6 * k,
    a: rot,
    flapOverPages: flapOverPages ? cover : null,
  }
  if (t > 1.23) {
    const spine = {
      x: x - w * .47,
      y: y - w * .47 * Math.sin(rot),
      z: thickness + 11 * k,
      w: 16 * k,
      h: h * .944,
      a: rot,
      corner: 0,
    }
    R.sheet('edge', spine, { tint: .6, alpha: s(1.23, 1.5, t) })
  }
  return top
}
function receipts(R: Renderer, c: Review, t: number, top: Stack, L: Layout, W: number, H: number) {
  if (c.years === 0 || t < 1.21) return
  const { w, k, portrait } = L
  const slips = c.key === 'refuse' ? 2 : 3
  for (let i = 0; i < slips; i++) {
    const sign = i === 0 ? -1 : 1
    const p = span(1.21 + i * .076, 1.87 + i * .082, t), e = out(p), end = s(3.16, 3.94, t)
    const tX = (i === 0 ? -.81 : i === 1 ? .87 : .78) * w
    const tY = (i === 0 ? .3 : i === 1 ? .16 : -.28) * w
    const targetX = portrait ? W * (i === 0 ? .21 : .8) : top.x + tX
    const targetY = portrait ? top.y + Math.sign(tY) * w * .48 : top.y + tY
    const f = {
      w: 287 * k,
      h: 438 * k,
      x: mix(top.x, targetX, e),
      y: mix(top.y, targetY, e),
      z: top.z * (1 - e) + Math.sin(p * pi) * 206 * k + 8 * k,
      a: top.a + sign * (i === 2 ? .37 : .59) * e + .16 * Math.sin(p * pi),
      curl: .088 * Math.sin(p * pi),
      flap: .07 * Math.sin(p * pi),
      phase: p * 4 + i,
      rx: -.33 * Math.sin(pi * p),
      ry: sign * .39 * Math.sin(pi * p),
    }
    f.x -= end * sign * (portrait ? .12 : .16) * w
    f.y += end * k * (i === 2 ? -31 : i === 1 ? 24 : 27)
    f.a += sign * end * .054
    if (i === 2 && t > 2.85) {
      f.y -= s(2.85, 3.5, t) * 52 * k
      f.a -= .08 * s(2.85, 3.55, t)
    }
    R.lay('stub' + i, f, {
      alpha: s(1.21 + i * .076, 1.265 + i * .076, t),
      shadow: .8,
      tint: 1 - (c.years >= 7 ? .21 : 0) * end,
    })
  }
}
const landing = (i: number, zero: boolean) => zero ? [1.22, 1.397, 1.608, 1.817][i] : 1.38 + i * .17
function chargePose(
  i: number,
  t: number,
  item: Charge,
  L: Layout,
  top: Stack,
  W: number,
  H: number,
  isZero: boolean,
  order: number,
) {
  const { k, w, portrait } = L
  const st = isZero ? .54 + i * .123 : 1.14 + i * .107, landed = landing(i, isZero)
  const p = span(st, landed, t),
    arc = Math.sin(pi * p),
    q = 1 - (1 - p) ** 2.25,
    flutter = spring(t - landed, 22, 11)
  const wide = [[.178, .602, -.185], [.392, .492, -.068], [.605, .48, .071], [.818, .583, .172]][i]
  const tall = [[.26, -.51, -.074], [.73, -.525, .047], [.263, .522, .037], [.743, .52, -.061]][i]
  let width = portrait ? Math.min(W * .463, H * .293) : W * .201
  let anchor = portrait
    ? [W * tall[0], H * .53 + tall[1] * width * 1.28, tall[2]]
    : [W * wide[0], H * wide[1], wide[2]]
  const dir = i < 2 ? -1 : 1, j = i % 2 === 0 ? -1 : 1
  let rx = arc * .37 * j, ry = arc * dir * .53
  let srcX = top.x + (i - 1.5) * w * .046, srcY = top.y + (1.5 - i) * w * .041
  let srcA = top.a + (i - 1.5) * .036
  let srcZ = top.z + 5 * k + i * 1.7
  if (isZero) {
    srcX += width * [-.59, -.17, .31, .63][i]
    srcY += width * [.31, -.3, -.21, .29][i]
    srcA += .18 * (i - 1.5)
    srcZ = 4 + i * 5
  }
  const puff = isZero ? 1 : 1.35
  const f = {
    gone: false,
    x: mix(srcX, anchor[0], q) + dir * 8 * flutter,
    y: mix(srcY, anchor[1], q) + 5 * flutter,
    w: width,
    h: width * 1.28,
    z: mix(srcZ, 18 + i * 2, q) + puff * arc * 146 * k + Math.abs(flutter) * 19,
    a: mix(srcA, anchor[2], q) + arc * dir * (i % 2 ? .22 : .12) + .045 * flutter,
    rx: rx + .073 * flutter,
    ry: ry + .04 * j * flutter,
    curl: .12 * arc + .064 * flutter,
    flap: .096 * arc * j + .025 * flutter,
    phase: p * 4 + i,
    corner: .39 + .16 * j,
  }
  if (!isZero) f.z += top.z * Math.max(0, 1 - Math.abs(f.x - top.x) / w) * q
  const begin = 2.935 + [.05, .18, .07, .17][i]
  if (item.status !== 'proven') {
    const v = span(begin, begin + (isZero ? .79 : .70), t)
    const lift = Math.sin(pi * v)
    const fly = v * v * (1.3 - .3 * v)
    // The exonerated pages slide out from under the verdict. The first gust lifts the leading corner.
    f.x += dir * fly * (W * .88 + width * .79) - dir * lift * .061 * w
    f.y += fly * H * (i % 2 === 0 ? -.37 : .43) - k * lift * 82
    f.a += dir * (i % 2 === 0 ? 1.04 : -.75) * fly + .052 * lift
    f.z += lift * (isZero ? 252 : 154) * k
    f.ry += dir * lift * .81
    f.rx += lift * .43 * j
    f.curl += lift * (.31 + .1 * Math.sin(6 * v + i))
    f.flap += lift * .16
    f.phase += v * 5
    f.corner += .83 * lift
    f.gone = v >= 1
  } else {
    const v = span(3.06 + i * .053, 3.81 + i * .065, t)
    const rise = Math.sin(pi * v), moving = sm(v)
    const side = (order - 1) * .103
    f.x = mix(f.x, top.x + w * side, moving)
    f.y = mix(f.y, top.y - w * .14 + order * w * .064, moving) - rise * 75 * k
    f.z = mix(f.z, top.z + 6 + order * 7, moving) + rise * 107 * k
    f.a = mix(f.a, top.a + side * 1.2, moving) + dir * .13 * rise
    f.curl += .094 * rise
    f.flap -= .08 * rise
    f.ry += dir * .43 * rise
    f.rx += .2 * rise
  }
  return f
}
function ruling(R: Renderer, c: Review, t: number, top: Stack, L: Layout, W: number, H: number) {
  const { k, w } = L
  const isZero = c.years === 0, heavy = c.years >= 7
  const start = isZero ? 3.36 : 3.74,
    v = span(start, isZero ? 4.318 : 4.282, t),
    sway = spring(t - (isZero ? 4.318 : 4.282), 22, 9),
    air = Math.sin(v * pi),
    e = sm(v)
  if (t < start) return
  const width = w * .914
  const a = top.a + (isZero ? -.036 : .026)
  const impact = spring(t - SEAL_AT, 64, 26) * (heavy ? 1.1 : .38)
  const z0 = top.z + (isZero ? 2 : 31 * k)
  const f = {
    x: top.x + k * ((1 - e) * (isZero ? 440 : 303) - air * (isZero ? 166 : 70) + sway * 13),
    y: top.y + k * (-(1 - e) * (isZero ? 735 : 880) + air * 122 - 7 * sway + impact * 3),
    z: z0 + (1 - v) ** 2 * 470 * k + air * (isZero ? 139 : 161) * k + Math.abs(sway) * 16,
    w: width,
    h: width * 1090 / 960,
    a: a + (1 - e) * .54 - Math.sin(v * pi) * .155 + .019 * sway,
    rx: -.31 * (1 - v) + air * .42 + .093 * sway,
    ry: .18 * (1 - v) + .46 * air * Math.sin(v * pi * 2 + .5),
    flap: .123 * air * Math.cos(v * pi) + .038 * sway,
    phase: v * 6.2,
    curl: .255 * air + .09 * sway,
    corner: .41 + .46 * air,
  }
  f.y -= Math.max(0, H * .50 - 490 * k) * (1 - s(0, .35, v))
  const alpha = s(start, start + .067, t)
  R.lay('judgment', f, { alpha, blur: 1.4 })
  const frame = verdictFrame(c.years, t)
  if (frame.term !== null) {
    const p = spring(t - PRINT_AT, 52, 23)
    R.sheet('term', { ...f, y: f.y + 5 * p * k }, { alpha: 1, tint: 1 - .25 * Math.abs(p) })
  }
  if (isZero) return
  const u = .248 * width, dy = .309 * f.h
  const pos = shift(f, u, dy)
  const scale = width * .337
  const mark = { ...f, ...pos, w: scale, h: scale, a: f.a - .22, corner: 0, flap: 0, curl: 0 }
  if (frame.stamped) R.sheet('seal', mark, { alpha: .936 })
  if (t < 5.045 || t > 5.78) return
  const lower = cl((t - 5.045) / .305), raise = span(5.44, 5.78, t)
  // Brief lift of the wrist, then accelerating contact. The rim stays planted through its rebound.
  const approach = 1 - .48 * s(0, .39, lower) + .072 * s(.39, .58, lower) -
    .592 * span(.58, 1, lower) ** (heavy ? 2.15 : 1.65)
  const up = approach + raise * raise * 1.18
  const sw = scale * .00439, b = spring(t - SEAL_AT, 62, 29)
  const dx = up * width * .505 + width * .42 * (1 - s(0, .43, lower)) + raise ** 3 * width * .28
  const z = f.z + up * (heavy ? 990 : 821) * k + Math.abs(b) * 18
  const x = pos.x + dx, y = pos.y - up * 460 * k + 2 * b - 1.19 * H * (1 - s(0, .41, lower) + raise ** 4)
  const ghost = scale * (1 + up * 1.4)
  R.sheet('blob', {
    ...mark,
    x: x + .075 * ghost + z * .21,
    y: y + .10 * ghost + z * .3,
    w: ghost * 1.29,
    h: ghost * 1.29,
    z: f.z,
  }, { alpha: .75 / (1 + up * 2) })
  R.pressAt(x, y, z, sw, -.15 + .43 * up + .016 * b, .38 * up + .019 * b, -.18 + .23 * up)
}
export function stage(R: Renderer, t: number, c: Review, W: number, H: number) {
  const L = dimensions(W, H), { k, w, portrait } = L
  const kept = c.charges.filter((item) => item.status === 'proven').length,
    heavy = c.years >= 7,
    isZero = c.years === 0
  const s1 = spring(t - 1.10, 68, 17), s2 = spring(t - SEAL_AT, 79, 23)
  const force = isZero ? 0 : (heavy ? 1 : .27)
  const shake = force * (s1 + 1.52 * s2)
  const toward = s(3.08, 4.67, t)
  const zoom = 1 + .026 * force * spring(t - 1.10, 37, 13) + .013 * force * s2 + (portrait ? .105 : .165) * toward
  const cam = [zoom, shake * 10 * k, shake * 19 * k - 11 * k * toward, 0]
  const warm = (isZero ? .96 : (heavy ? 0 : .22)) * s(1.36, 4.91, t)
  const cold = (heavy ? .98 : .07) * s(.66, 1.62, t)
  R.begin(W, H, cam, .25 * warm - .26 * cold, heavy ? s(.97, 2.4, t) * (.39 + .61 * toward) : 0)
  R.room(
    'table',
    t,
    warm,
    cold,
    portrait ? .15 : .5,
    0,
    0,
    heavy ? s(4.28, 5.53, t) * .155 : 0,
    Math.abs(s1) * force,
  )
  R.dustAt(t)
  const center = { x: W * (portrait ? .5 : .511), y: H * (portrait ? .523 : .563), a: isZero ? -.018 : -.085 }
  const top = isZero ? { ...center, z: 0, flapOverPages: null } : folder(R, t, center, L, kept, heavy)
  if (!isZero) R.dustAt(t - 1.10, top.x, top.y, w * .46, heavy ? 286 : 97)
  receipts(R, c, t, top, L, W, H)
  if (t > 1.145 || isZero) {
    const order = t < 2.96
      ? [0, 1, 2, 3]
      : [0, 1, 2, 3].sort((a, b) =>
        Number(c.charges[b].status === 'proven') - Number(c.charges[a].status === 'proven')
      )
    let seq = 0
    for (let i of order) {
      const item = c.charges[i]
      const f = chargePose(i, t, item, L, top, W, H, isZero, seq)
      if (item.status === 'proven') seq++
      if (f.gone) continue
      const alpha = 1
      R.lay('page' + i, f, { alpha })
      const impression = span(landing(i, isZero) - .027, landing(i, isZero) + .075, t)
      if (impression > 0) {
        R.sheet('result' + i, f, { progress: impression, slant: -.004, tint: .82 + .18 * impression })
      }
      if (item.struck) {
        // End the last stroke at the same moment for every defense.
        const count = c.charges.filter((charge) => charge.struck).length
        const remaining = c.charges.slice(i + 1).filter((charge) => charge.struck).length
        const strike = 2.25 - remaining * (count === 4 ? .14 : .18)
        if (t >= strike) R.sheet('cross' + i, f, { progress: span(strike, strike + .182, t), alpha })
      }
    }
  }
  if (top.flapOverPages) R.lay('case', top.flapOverPages, { shadow: .86 })
  ruling(R, c, t, top, L, W, H)
  if (!isZero) R.dustAt(t - SEAL_AT, W * .65, H * .74, 104 * k, heavy ? 102 : 35)
}
