// Страница для подбора звуков. Игре не нужна.
//   /sound.html          послушать, подвинуть числа, подставить свой файл, скопировать результат
//   /sound.html?check    проверить все звуки без колонок: не молчат, не хрипят, не щёлкают в конце
import { AMBIENCE, EFFECTS, type Ambience, type AmbienceId, type Effect, type EffectId, type Hum, type HumLayer, type Layer, type Recipe } from '../sound/sounds.ts'
import { createSound, DEFAULT_VOLUMES, type Bank, type Channel } from '../sound/player.ts'
import { lengthOf, render } from '../sound/synth.ts'

const GROUPS: [string, Partial<Record<EffectId, string>>][] = [
  ['Интерфейс', { click: 'Нажатие кнопки', open: 'Открыть адрес', reveal: 'Ключ открыл операцию' }],
  ['Охота', { linkYes: 'Связь засчитана', linkNo: 'Связь не доказана', attackOk: 'Письмо сработало', attackFail: 'Письмо не сработало', outOfTries: 'Попытки кончились' }],
  ['Следствие', { trustUp: 'Доверие выросло', trustDown: 'Доверие упало', timeMore: 'Времени больше', timeLess: 'Времени меньше', progressUp: 'Следствие продвинулось', progressDown: 'Следствие потеряло след' }],
  ['Суд', { disputeOk: 'Улика ослабла', disputeWeak: 'Возражение не помогло', disputeCaught: 'Поймали на лжи' }],
  ['Общее', { phase: 'Смена сцены' }],
]
const HUMS: Record<AmbienceId, string> = { player: 'Фон охоты', investigator: 'Фон следствия', court: 'Фон суда' }

type Pick = { kind: 'effects'; id: EffectId } | { kind: 'ambience'; id: AmbienceId }
const STORE = 'sound-edits'
const original: Bank = { effects: EFFECTS, ambience: AMBIENCE }
const bank: Bank = structuredClone(original)
const names = new Map<string, string>()

const $ = <T extends Element>(s: string) => document.querySelector<T>(s)!
function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: object = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  Object.assign(e, props)
  e.append(...kids)
  return e
}

const get = (p: Pick): Effect | Ambience => (p.kind === 'effects' ? bank.effects[p.id] : bank.ambience[p.id])
const set = (p: Pick, s: Effect | Ambience) => Object.assign(bank[p.kind], { [p.id]: s })
const first = (p: Pick): Effect | Ambience => (p.kind === 'effects' ? original.effects[p.id] : original.ambience[p.id])
const changed = (p: Pick) => JSON.stringify(get(p)) !== JSON.stringify(first(p))
const all: Pick[] = [
  ...(Object.keys(EFFECTS) as EffectId[]).map((id) => ({ kind: 'effects' as const, id })),
  ...(Object.keys(AMBIENCE) as AmbienceId[]).map((id) => ({ kind: 'ambience' as const, id })),
]
const title = (p: Pick) => (p.kind === 'ambience' ? HUMS[p.id] : (GROUPS.map(([, g]) => g[p.id]).find(Boolean) ?? p.id))

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const numberIn = (value: unknown, min: number, max: number) => typeof value === 'number' && value >= min && value <= max
const optionalIn = (value: unknown, min: number, max: number) => value === undefined || numberIn(value, min, max)
const sources: ReadonlySet<unknown> = new Set(['sine', 'triangle', 'square', 'sawtooth', 'noise'])
const filters: ReadonlySet<unknown> = new Set(['lowpass', 'highpass', 'bandpass'])

function validFilter(value: unknown) {
  return value === undefined || isRecord(value) && filters.has(value.type)
    && numberIn(value.freq, 30, 8000) && optionalIn(value.to, 30, 8000) && optionalIn(value.q, 0, 1000)
}

function validSource(value: Record<string, unknown>, maxGain: number) {
  return sources.has(value.source) && optionalIn(value.freq, 30, 8000) && numberIn(value.gain, 0, maxGain) && validFilter(value.filter)
}

function isLayer(value: unknown): value is Layer {
  return isRecord(value) && validSource(value, 1) && optionalIn(value.to, 30, 8000) && optionalIn(value.at, 0, 2)
    && numberIn(value.attack, 0.001, 1) && numberIn(value.decay, 0.01, 3)
}

function isHumLayer(value: unknown): value is HumLayer {
  if (!isRecord(value) || !validSource(value, 0.4) || 'attack' in value) return false
  const sway = value.sway
  return sway === undefined || isRecord(sway) && numberIn(sway.rate, 0.02, 5) && numberIn(sway.depth, 0, 1)
}

function isRecipe(value: unknown): value is Recipe {
  return isRecord(value) && !('file' in value) && !('hum' in value) && optionalIn(value.echo, 0, 1) && optionalIn(value.vary, 0, 0.3)
    && Array.isArray(value.layers) && value.layers.length > 0 && value.layers.every(isLayer)
}

function isHum(value: unknown): value is Hum {
  return isRecord(value) && !('file' in value) && !('layers' in value) && optionalIn(value.echo, 0, 1)
    && Array.isArray(value.hum) && value.hum.length > 0 && value.hum.every(isHumLayer)
}

function restoreEdits(value: unknown): boolean {
  if (!isRecord(value)) return false
  const edits: [Pick, Recipe | Hum][] = []
  for (const pick of all) {
    const key = `${pick.kind}.${pick.id}`
    if (!Object.hasOwn(value, key)) continue
    const edit = value[key]
    if (pick.kind === 'effects' && isRecipe(edit)) edits.push([pick, edit])
    else if (pick.kind === 'ambience' && isHum(edit)) edits.push([pick, edit])
    else return false
  }
  if (edits.length !== Object.keys(value).length) return false
  for (const [pick, edit] of edits) set(pick, edit)
  return true
}

function loadEdits(status: HTMLElement) {
  let text: string | null
  try {
    text = localStorage.getItem(STORE)
  } catch {
    status.textContent = 'Не удалось прочитать настройки звука. Используются исходные звуки.'
    return
  }
  if (text === null) return
  try {
    if (restoreEdits(JSON.parse(text))) return
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
  }
  status.textContent = 'Настройки звука повреждены. Используются исходные звуки.'
}

function page() {
  const storageStatus = $<HTMLElement>('#storage-status')
  loadEdits(storageStatus)

  const sound = createSound(DEFAULT_VOLUMES, bank)
  let now: Pick = all[0]
  let humOn: AmbienceId | null = null

  function listen(p: Pick) {
    sound.unlock()
    if (p.kind === 'effects') return sound.play(p.id)
    humOn = humOn === p.id ? null : p.id
    sound.ambience(humOn)
    tools()
  }

  function list() {
    const item = (p: Pick) => {
      const b = el('button', { onclick: () => { now = p; show(); listen(p) } }, title(p), changed(p) ? el('i', {}, 'изменён') : '')
      b.setAttribute('aria-current', String(p.id === now.id))
      return b
    }
    const groups = GROUPS.flatMap(([name, g]) => [el('h2', {}, name), ...(Object.keys(g) as EffectId[]).map((id) => item({ kind: 'effects', id }))])
    $('nav').replaceChildren(
      el('h1', {}, 'Звуки игры'), el('p', {}, 'Все звуки временные. Нажмите, чтобы послушать.'), ...groups,
      el('h2', {}, 'Фон'), ...(Object.keys(HUMS) as AmbienceId[]).map((id) => item({ kind: 'ambience', id })),
    )
  }

  // В банке для прослушивания временный файл может замещать сохранённый рецепт.
  const changes = Object.fromEntries(all.filter(changed).map((p) => [`${p.kind}.${p.id}`, get(p)]))
  function saveEdit() {
    const key = `${now.kind}.${now.id}`
    const value = get(now)
    if (!changed(now)) delete changes[key]
    else if ('file' in value) return
    else changes[key] = value
    try {
      localStorage.setItem(STORE, JSON.stringify(changes))
      storageStatus.textContent = ''
    } catch {
      storageStatus.textContent = 'Не удалось сохранить настройки звука. Изменения действуют до закрытия страницы.'
    }
  }

  function edited() {
    saveEdit()
    if (now.kind === 'ambience' && humOn === now.id) {
      sound.ambience(null)
      sound.ambience(humOn)
    }
    list()
    tools()
    void draw()
  }

  const canvas = el('canvas', { onclick: () => listen(now) })
  canvas.setAttribute('role', 'img')
  let drawing = 0
  async function draw() {
    const turn = ++drawing
    const s = get(now)
    const buffer = 'file' in s ? await new OfflineAudioContext(1, 1, 44_100).decodeAudioData(await (await fetch(s.file)).arrayBuffer()).catch(() => null) : await render(s)
    if (turn !== drawing) return
    const dpr = devicePixelRatio
    const [w, h] = [(canvas.width = canvas.clientWidth * dpr), (canvas.height = canvas.clientHeight * dpr)]
    const g = canvas.getContext('2d')!
    g.fillStyle = '#1c1a14'
    g.font = `${13 * dpr}px system-ui`
    if (!buffer) return g.fillText('Этот файл браузер не умеет проигрывать', 14 * dpr, 24 * dpr)
    const data = buffer.getChannelData(0)
    // Тихий хвост эха не рисуем, иначе сам звук сжимается в полоску слева.
    let end = data.length
    while (end > 1 && Math.abs(data[end - 1]) < 0.004) end--
    const step = end / w
    for (let x = 0; x < w; x++) {
      let top = 0
      for (let i = Math.floor(x * step); i < (x + 1) * step && i < end; i++) top = Math.max(top, Math.abs(data[i]))
      const y = Math.max(dpr, Math.min(1, top) * (h - 40 * dpr))
      g.fillRect(x, (h - y) / 2, 1, y)
    }
    const { peak } = measure(buffer)
    const text = `${(end / buffer.sampleRate).toFixed(2)} с, пик ${Math.round(peak * 100)}%${peak > 1 ? ': слишком громко' : ''}`
    g.fillText(text, 14 * dpr, h - 10 * dpr)
    canvas.setAttribute('aria-label', `Форма звука: ${text}`)
  }

  function slider(name: string, value: number, [min, max]: [number, number], unit: string, put: (v: number) => void, log = false) {
    // Высоту слышим как отношение частот, поэтому её ползунок логарифмический.
    const to = (v: number) => (log ? Math.log(v / min) / Math.log(max / min) : (v - min) / (max - min))
    const from = (x: number) => (log ? min * (max / min) ** x : min + (max - min) * x)
    const fmt = (v: number) => (unit === '%' ? `${Math.round(v * 100)}%` : `${v >= 10 ? Math.round(v) : +v.toFixed(3)} ${unit}`)
    const out = el('output', {}, fmt(value))
    const input = el('input', { type: 'range', min: '0', max: '1', step: '0.001', value: String(to(value)) })
    const read = () => {
      const v = from(Number(input.value))
      return v >= 10 ? Math.round(v) : +v.toFixed(3)
    }
    input.oninput = () => (out.textContent = fmt(read()))
    input.onchange = () => { put(read()); edited(); if (now.kind === 'effects') listen(now) }
    return el('label', {}, out, name, input)
  }

  function choose<T extends string>(name: string, value: T, options: Record<T, string>, put: (v: T) => void) {
    const s = el('select', {}, ...Object.entries<string>(options).map(([v, text]) => el('option', { value: v, selected: v === value }, text)))
    s.onchange = () => { put(s.value as T); edited(); controls(); if (now.kind === 'effects') listen(now) }
    return el('label', {}, name, s)
  }

  function layerBox(l: Layer | HumLayer, i: number, list: (Layer | HumLayer)[]) {
    const box = el('div', { className: 'grid' })
    const hz: [number, number] = [30, 8000]
    box.append(choose('Генератор', l.source, { sine: 'Чистый тон', triangle: 'Мягкий тон', square: 'Писк', sawtooth: 'Жужжание', noise: 'Шум' }, (v) => {
      l.source = v
      if (v !== 'noise') l.freq ??= 440
    }))
    if (l.source !== 'noise') box.append(slider('Высота', l.freq ?? 440, hz, 'Гц', (v) => (l.freq = v), true))
    if ('attack' in l) {
      if (l.source !== 'noise') box.append(slider('Съезжает к', l.to ?? l.freq ?? 440, hz, 'Гц', (v) => (l.to = v), true))
      box.append(
        slider('Начинается через', l.at ?? 0, [0, 2], 'с', (v) => (l.at = v)),
        slider('Нарастает', l.attack, [0.001, 1], 'с', (v) => (l.attack = v), true),
        slider('Затихает', l.decay, [0.01, 3], 'с', (v) => (l.decay = v), true),
      )
    }
    box.append(slider('Громкость', l.gain, [0, 'attack' in l ? 1 : 0.4], '%', (v) => (l.gain = v)))
    box.append(choose('Фильтр', l.filter?.type ?? 'none', { none: 'Нет', lowpass: 'Глуше', highpass: 'Тоньше', bandpass: 'Узкая полоса' }, (v) => {
      if (v === 'none') delete l.filter
      else l.filter = { ...(l.filter ?? { freq: 1000 }), type: v }
    }))
    const f = l.filter
    if (f) {
      box.append(slider('Частота фильтра', f.freq, hz, 'Гц', (v) => (f.freq = v), true))
      if ('attack' in l) box.append(slider('Фильтр съезжает к', (f as NonNullable<Layer['filter']>).to ?? f.freq, hz, 'Гц', (v) => Object.assign(f, { to: v }), true))
    }
    if (!('attack' in l)) {
      const sway = l.sway ?? { rate: 0.1, depth: 0 }
      box.append(
        slider('Плавает, раз в секунду', sway.rate, [0.02, 5], '', (v) => { sway.rate = v; l.sway = sway }, true),
        slider('Насколько плавает', sway.depth, [0, 1], '%', (v) => { sway.depth = v; l.sway = sway }),
      )
    }
    const remove = el('button', { type: 'button', onclick: () => { list.splice(i, 1); edited(); controls() } }, 'Убрать слой')
    return el('fieldset', {}, el('legend', {}, `Слой ${i + 1}`), box, ...(list.length > 1 ? [remove] : []))
  }

  async function copy(status: HTMLOutputElement) {
    const out = (kind: Pick['kind']) => Object.fromEntries(all.filter((p) => p.kind === kind && changed(p)).map((p) => {
      const s = get(p)
      return [p.id, 'file' in s ? { ...s, file: `sounds/${names.get(s.file) ?? s.file}` } : s]
    }))
    const text = all.some(changed) ? JSON.stringify({ EFFECTS: out('effects'), AMBIENCE: out('ambience') }, null, 2) : ''
    if (!text) {
      status.textContent = 'Изменений нет'
      return
    }
    try {
      await navigator.clipboard.writeText(text)
      status.textContent = 'Скопировано'
    } catch {
      status.textContent = 'Браузер не дал скопировать'
    }
  }

  const bar = el('div', { className: 'bar' })
  const panel = el('div')
  function tools() {
    const fileInput = el('input', { type: 'file', accept: 'audio/*' })
    fileInput.onchange = () => {
      const f = fileInput.files?.[0]
      if (!f) return
      const url = URL.createObjectURL(f)
      names.set(url, f.name)
      set(now, { file: url })
      edited()
      controls()
      if (now.kind === 'effects') listen(now)
    }
    const copyStatus = el('output')
    const copyButton = el('button', { onclick: () => void copy(copyStatus) }, 'Скопировать все изменения')
    bar.replaceChildren(
      el('button', { className: 'main', onclick: () => listen(now) }, now.kind === 'ambience' && humOn === now.id ? 'Остановить' : 'Послушать'),
      el('label', { className: 'file' }, 'Подставить файл', fileInput),
      ...(changed(now) ? [el('button', { onclick: () => { set(now, structuredClone(first(now))); edited(); controls() } }, 'Вернуть как было')] : []),
      copyButton, copyStatus,
    )
  }

  function controls() {
    const s = get(now)
    tools()
    const body: Node[] = []
    if ('file' in s) {
      body.push(el('p', {}, `Сейчас звучит файл ${names.get(s.file) ?? s.file}. Файл и его громкость действуют до обновления страницы. Сохранённые слои остаются в браузере.`),
        el('div', { className: 'grid' }, slider('Громкость файла', s.gain ?? 1, [0, 1], '%', (v) => (s.gain = v))))
    } else {
      const layers: (Layer | HumLayer)[] = 'hum' in s ? s.hum : s.layers
      const common = el('div', { className: 'grid' }, slider('Эхо', s.echo ?? 0, [0, 1], '%', (v) => (s.echo = v)))
      if ('layers' in s) common.append(slider('Разброс высоты при повторе', s.vary ?? 0, [0, 0.3], '%', (v) => (s.vary = v)))
      body.push(...layers.map((l, i) => layerBox(l, i, layers)), el('fieldset', {}, el('legend', {}, 'Весь звук'), common,
        el('button', { type: 'button', onclick: () => { layers.push(structuredClone(layers.at(-1)!)); edited(); controls() } }, 'Добавить слой')))
    }
    panel.replaceChildren(...body)
  }

  function show() {
    list()
    $('#sound').replaceChildren(el('header', {}, el('h2', {}, title(now)), el('code', {}, now.id)), canvas, bar, panel)
    controls()
    void draw()
  }

  const CHANNELS: Record<Channel, string> = { master: 'Общая', effects: 'Эффекты', ambience: 'Фон' }
  for (const [ch, name] of Object.entries(CHANNELS) as [Channel, string][]) {
    const out = el('output', {}, `${Math.round(DEFAULT_VOLUMES[ch] * 100)}%`)
    const input = el('input', { type: 'range', min: '0', max: '1', step: '0.01', value: String(DEFAULT_VOLUMES[ch]) })
    input.oninput = () => { sound.setVolume(ch, Number(input.value)); out.textContent = `${Math.round(Number(input.value) * 100)}%` }
    $('#volumes .grid').append(el('label', {}, out, name, input))
  }
  addEventListener('resize', () => void draw())
  show()
}

function measure(b: AudioBuffer) {
  let peak = 0
  let finite = true
  let tail = 0
  for (let ch = 0; ch < b.numberOfChannels; ch++) {
    const d = b.getChannelData(ch)
    for (const x of d) {
      if (!Number.isFinite(x)) finite = false
      peak = Math.max(peak, Math.abs(x))
    }
    tail = Math.max(tail, ...d.subarray(-64).map(Math.abs))
  }
  return { peak, finite, tail }
}

async function check() {
  const bad: string[] = []
  const peaks: Record<string, number> = {}
  for (const p of all) {
    const s = first(p)
    if ('file' in s) continue
    const [a, b] = [await render(s), await render(s)]
    const { peak, finite, tail } = measure(a)
    peaks[p.id] = +peak.toFixed(2)
    if (!finite) bad.push(`${p.id}: в звуке не числа`)
    if (peak < 0.03) bad.push(`${p.id}: почти не слышно`)
    if (peak > 1) bad.push(`${p.id}: перегруз`)
    if (p.kind === 'effects' && tail > 0.002) bad.push(`${p.id}: обрывается щелчком`)
    const midEcho = 'layers' in s && s.echo ? Math.floor((lengthOf(s) * a.sampleRate + a.length) / 2) : null
    for (let ch = 0; ch < a.numberOfChannels; ch++) {
      const samples = a.getChannelData(ch)
      const again = b.getChannelData(ch)
      const differ = samples.reduce((m, x, i) => Math.max(m, Math.abs(x - again[i])), 0)
      if (!Number.isFinite(differ) || differ > 1e-4) bad.push(`${p.id}, канал ${ch + 1} — расхождение ${differ}`)
      if (midEcho !== null && !samples.subarray(midEcho).some(x => x !== 0)) bad.push(`${p.id}, канал ${ch + 1} — эхо обрывается`)
    }
  }
  // Плеер целиком: до unlock() молчит и не падает, после играет, меняет фон и закрывается.
  const sound = createSound()
  sound.play('click')
  sound.ambience('player')
  sound.unlock()
  for (let i = 0; i < 40; i++) sound.play((Object.keys(EFFECTS) as EffectId[])[i % 18])
  sound.react([{ type: 'phase', phase: 'court' }, { type: 'dispute', result: 'caught' }])
  sound.ambience('court')
  sound.ambience(null)
  sound.setVolume('master', 5)
  if (sound.volumes().master !== 1) bad.push('громкость выходит за пределы')
  await sound.close()
  return { ok: !bad.length, bad, peaks }
}

if (new URLSearchParams(location.search).has('check')) {
  const out = el('pre', {}, '…')
  document.body.replaceChildren(out)
  check().then((r) => (out.textContent = JSON.stringify(r, null, 1)), (e) => (out.textContent = `ошибка: ${e}`))
} else page()
