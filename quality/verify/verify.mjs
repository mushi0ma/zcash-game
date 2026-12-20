#!/usr/bin/env node
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { debugActions, verifyAutosave, verifyDebug, verifyDebugRelease, verifyDebugRetry, withDevServer } from './debug.mjs'
import { verifyHunt, verifyHuntBlocked, verifyEnglishHunt, verifyEnglishScreen } from './hunt.mjs'
import { afterwordChecks } from './afterword.mjs'
import { casefallChecks } from './casefall.mjs'
import { audioChecks } from './game-audio.mjs'
import { choiceChecks } from './choices.mjs'
import { trailChecks } from './trail.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const prefix = '/verify/nested/'
const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm',
  '.ogg': 'audio/ogg', '.wav': 'audio/wav',
  '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.ttf': 'font/ttf', '.svg': 'image/svg+xml', '.png': 'image/png',
}
const phases = ['prologue', 'hunt:target1', 'hunt:target2', 'receive', 'hunt:target3', 'dest', 'hide', 'key', 'account', 'cash', 'defense', 'court', 'end']
const cliPrologue = [1, 1, 2, 2, 2, 1, 1, 2, 2, 2, 1]
const cliEndings = [
  { id: 'closed', options: [1, 3, 3, 2, 1, 1], years: 3, ending: 'Ключа нет, деньги так и не нашли.' },
  { id: 'needless', options: [1, 1, 1, 1, 1], years: 9, ending: 'Ключ не понадобился: хватило того, что было открыто.' },
  { id: 'partial', options: [1, 3, 2, 2, 1, 1], years: 4, ending: 'Ключ открыл только часть.' },
  { id: 'full', options: [1, 2, 1, 1, 2, 1, 1], years: 9, ending: 'Ключ раскрыл всё.' },
  { id: 'pair-first', options: [2, 3, 3, 1, 2, 1], years: 9, ending: 'Ключ не понадобился: хватило того, что было открыто.' },
  { id: 'pair-second', options: [2, 3, 3, 1, 3, 1], years: 7, ending: 'Ключ не понадобился: хватило того, что было открыто.' },
  { id: 'caught', options: [1, 2, 1, 1, 2, 2, 1], years: 10, ending: 'Ключ раскрыл всё.' },
]
const cliEvidence = [1, 1, 2, 2, 2, 2, 4, 2, 5, 2, 4, 2, 1, 1, 2, 2, 2, 1, 1, 3, 3, 2, 1, 1]
const cliHunt = [1, 1, 2, 2, 1, 1, 2, 2, 1, 1, 2, 2, 3, 1, 2, 1, 2, 3, 2, 1, 4, 1, 1, 2, 2, 2, 1, 1, 3, 3, 2, 1, 1]
const exec = promisify(execFile)

class CheckFailure extends Error {}
function requireThat(condition, message) {
  if (!condition) throw new CheckFailure(message)
}

function requirePrologue(scene) {
  const preview = scene.preview
  requireThat(preview?.location === 'court' && Object.keys(preview).sort().join(',') === 'location,operations'
    && Array.isArray(preview.operations) && preview.operations.length === 2
    && preview.operations.every((operation, index) => operation?.id === `sealed-${index + 1}` && operation.opened === false
      && Object.keys(operation).sort().join(',') === 'id,opened'), 'Пролог должен содержать две закрытые операции без данных транзакций.')
  requireThat(scene.graph.nodes.length === 0 && scene.graph.payments.length === 0 && scene.graph.links.length === 0
    && scene.revealed === null && scene.verdict === null, 'В прологе граф должен быть пуст, раскрытие и приговор отсутствовать.')
}

async function startServer() {
  const dist = await realpath(join(root, 'dist')).catch(() => null)
  requireThat(dist && ['index.html', 'check.html', 'sound.html'].every((page) => existsSync(join(dist, page))), 'Сначала выполните pnpm build для трёх страниц.')
  const served = new Map()
  const server = createServer(async (request, response) => {
    try {
      const { pathname } = new URL(request.url, 'http://localhost')
      if (!pathname.startsWith(prefix)) return response.writeHead(404).end()
      const file = await realpath(resolve(dist, decodeURIComponent(pathname.slice(prefix.length))))
      if (!file.startsWith(dist + sep)) return response.writeHead(404).end()
      const body = await readFile(file)
      served.set(pathname, createHash('sha256').update(body).digest('hex'))
      response.writeHead(200, { 'Content-Type': mime[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' }).end(body)
    } catch {
      response.writeHead(404).end()
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return {
    server,
    url: `http://127.0.0.1:${server.address().port}${prefix}`,
    fingerprint() {
      return createHash('sha256').update(JSON.stringify([...served.entries()].sort())).digest('hex')
    },
  }
}

async function withPage(browser, url, drive, { allowLocalWebSocket = false, mobile = false } = {}) {
  const page = await browser.newPage({ serviceWorkers: 'block', hasTouch: mobile, isMobile: mobile })
  page.setDefaultTimeout(8_000)
  page.setDefaultNavigationTimeout(8_000)
  let errors = 0
  let outside = 0
  page.on('pageerror', () => errors++)
  await page.route('**/*', (route) => {
    if (route.request().url().startsWith(url)) return route.continue()
    outside++
    return route.abort()
  })
  await page.routeWebSocket('**/*', (socket) => {
    if (allowLocalWebSocket && socket.url().replace(/^ws/, 'http').startsWith(url)) {
      socket.connectToServer()
      return
    }
    outside++
    return socket.close()
  })
  const open = async (path) => {
    const response = await page.goto(url + path)
    requireThat(response?.ok(), 'Страница не ответила успешно.')
  }
  const read = async (path) => {
    await open(path)
    await page.waitForFunction(() => /^\s*(?:\{|ошибка:)/.test(document.querySelector('pre')?.textContent ?? ''))
    const output = await page.locator('pre').innerText()
    return output.startsWith('ошибка:') ? output : JSON.parse(output)
  }
  try {
    const result = await drive({ page, open, read })
    requireThat(outside === 0, 'Страница попыталась обратиться за пределы временного сервера.')
    requireThat(errors === 0, 'Браузер сообщил об исключении на странице.')
    return result
  } finally {
    await page.context().close()
  }
}

const { hearingChecks } = await import(pathToFileURL(join(root, 'quality/verify/hearing.mjs')).href)
const { windowChecks } = await import(pathToFileURL(join(root, 'quality/verify/window.mjs')).href)
const { twoHuntChecks } = await import(pathToFileURL(join(root, 'quality/verify/two-hunts.mjs')).href)
const { replayChecks } = await import(pathToFileURL(join(root, 'quality/verify/replay.mjs')).href)
const replay = replayChecks(requireThat, verifyEnglishScreen)
const hunts = twoHuntChecks(requireThat, verifyEnglishScreen)
const crossing = windowChecks(requireThat, verifyEnglishScreen)
const hearing = hearingChecks(requireThat, verifyEnglishScreen)
const trail = trailChecks(requireThat)
const choices = choiceChecks(requireThat)
const casefall = casefallChecks(requireThat)
const afterword = afterwordChecks(requireThat)
const webChecks = [
  ...afterword,
  ...casefall,
  ...audioChecks(requireThat),
  ...choices,
  ...trail,
  ...hearing,
  ...crossing,
  ...hunts,
  ...replay,
  ['V7-hunt', ['index.html', 'Марат', 'Неверная дата', 'Перезагрузка', 'Повтор', 'Верное письмо', 'Тимур', 'T5',
    'Сопоставить входы', 'Перезагрузка', 'Проверить A4 и A2', 'Открыть A4', 'Повторить проверку', 'Верное письмо', 'Перезагрузка'],
    context => verifyHunt(context, requireThat)],
  ['V7-english', ['EN', 'Marat', 'Смена языка', 'Письмо и отказ', 'Восстановление', 'Образец', 'Timur', 'T5', 'A4', 'T7', 'Обещание', 'Получение'],
    context => verifyEnglishHunt(context, requireThat)],
  ['V7-hunt-blocked', ['index.html', 'Повреждённое сохранение', 'Перезагрузка', 'Три ошибки', 'Тимур'],
    context => verifyHuntBlocked(context, requireThat)],
  ['V1-browser', phases.map((phase) => `check.html?scene=${phase}`), async ({ read }) => {
    const observed = []
    for (const [index, phase] of phases.entries()) {
      const scene = await read(`check.html?scene=${phase}`)
      const observer = index < 5 ? 'player' : index < 10 ? 'investigator' : 'court'
      requireThat(scene.phase === phase && scene.observer === observer, `Не открылась ожидаемая сцена ${phase}.`)
      if (phase === 'prologue') requirePrologue(scene)
      else requireThat(scene.preview === null, `Предпросмотр пролога присутствует в фазе ${phase}.`)
      if (phase === 'hunt:target3') {
        requireThat(scene.hunt === null && scene.graph.payments.length === 0 && scene.graph.nodes.filter((node) => node.kind === 'sealed' && !node.opened).length === 2, 'У третьей цели ожидались два закрытых узла без платежей.')
      }
      observed.push({ phase, observer })
    }
    return { scenes: observed, prologue: { location: 'court', sealed: 2, graphEmpty: true, revealed: false, verdict: false }, target3: { sealed: 2, payments: 0 } }
  }],
  ['V2', [
    'check.html?scene=defense&hide=separate&key=refuse',
    'check.html?scene=defense&hide=separate&key=incoming',
    'check.html?scene=account&hide=together&key=full',
    'check.html?scene=defense&receive=fresh&dest=drop&hide=together&key=full&account=move&cash=later',
  ], async ({ read }) => {
    const refused = await read('check.html?scene=defense&hide=separate&key=refuse')
    requireThat(refused.phase === 'defense' && refused.revealed === null, 'При отказе граф раскрытия должен отсутствовать.')
    const incoming = await read('check.html?scene=defense&hide=separate&key=incoming')
    const notes = incoming.revealed?.payments.filter((payment) => payment.memo).length
    requireThat(incoming.phase === 'defense' && notes === 1, 'Ключ на входящие должен открыть ровно одну записку.')
    const choices = 'receive=fresh&dest=drop&hide=together&key=full&account=move&cash=later'
    const account = await read('check.html?scene=account&hide=together&key=full')
    requireThat(account.phase === 'account' && account.revealed === null, 'До сцены защиты раскрытие недоступно.')
    const full = await read(`check.html?scene=defense&${choices}`)
    const opened = full.revealed?.nodes.filter((node) => node.kind === 'sealed' && node.opened).length
    const sealed = full.revealed?.nodes.filter((node) => node.kind === 'sealed' && !node.opened).length
    requireThat(full.phase === 'defense' && opened > 0 && sealed > 0, 'После переноса счёта полный ключ должен открыть только часть закрытых узлов.')
    const ids = JSON.parse(await readFile(join(root, 'data/txids.json'), 'utf8'))
    const protectedTransfers = [1, 2, 3].filter(n => full.revealed.nodes.some(node =>
      node.kind === 'sealed' && !node.opened && node.txid === ids['later_' + n + '_move_drop']))
    requireThat(protectedTransfers.length === 3, 'Новый счёт должен оставить все три вывода закрытыми.')
    return { refused: false, incomingNotes: notes, beforeDefense: false, afterAccountMove: { opened, sealed, hiddenTransfers: protectedTransfers.length } }
  }],
  ['V3-browser', [
    'check.html?scene=court&dispute=caught',
    'check.html?scene=end&receive=fresh&dest=drop&hide=separate&key=refuse&cash=later',
  ], async ({ read }) => {
    const court = await read('check.html?scene=court&dispute=caught')
    requireThat(court.phase === 'court' && court.verdict?.caught === true && court.disputes.length === 0, 'Суд должен зафиксировать ложь и закрыть список возражений.')
    const end = await read('check.html?scene=end&receive=fresh&dest=drop&hide=separate&key=refuse&cash=later')
    requireThat(end.phase === 'end' && end.verdict?.ending === 'closed' && end.verdict?.years === 3 && end.verdict?.money.kept === 217_000, 'В финале без ключа ожидались 3 года и остаток 217 000 zatoshi.')
    return { caught: true, availableDisputesAtCourt: 0, closedYears: 3, keptZatoshi: 217_000 }
  }],
  ['V4-unreachable', ['check.html?scene=account&key=refuse', 'check.html?scene=account&account=move'], async ({ read }) => {
    const output = await read('check.html?scene=account&key=refuse')
    requireThat(typeof output === 'string' && output.includes('scene: до сцены нельзя дойти с выбранными параметрами'), 'Ожидалось объяснение, почему вопрос о новом счёте недостижим.')
    const future = await read('check.html?scene=account&account=move')
    requireThat(typeof future === 'string' && future.includes('account: к этой сцене решение ещё не принято'), 'Ожидался отказ на решение из будущей сцены.')
    for (const query of ['scene=court&keey=probe', 'scene=court&key=full&key=probe', 'scene=prologue&dispute=caught']) {
      const answer = await read('check.html?' + query)
      requireThat(typeof answer === 'string' && answer.startsWith('ошибка') && !answer.includes('probe'), 'Ожидалась ошибка параметра без отражения ввода.')
    }
    return { unreachableRejected: true, futureChoiceRejected: true, otherInvalidQueries: 3 }
  }],
  ['V4-sound-check', ['sound.html?check'], async ({ read }) => {
    const output = await read('sound.html?check')
    requireThat(Array.isArray(output?.bad) && output.peaks, 'Страница звука не вернула результаты измерений.')
    const signals = Object.keys(output.peaks).length
    requireThat(output.ok === true && output.bad.length === 0 && signals === 21,
      [`Измерено сигналов ${signals} из 21.`, ...output.bad.slice(0, 3)].join(' '))
    return { ok: true, signals }
  }],
  ['V4-sound-editor', ['sound.html', 'Скопировать все изменения', 'Смена сцены', 'Добавить слой', 'Перезагрузка', 'Подставить WAV', 'Изменить другой звук', 'Перезагрузка', 'Вернуть как было', 'Фон охоты', 'Остановить'], async ({ page, open }) => {
    const button = (name) => page.getByRole('button', { name, exact: true })
    const storedPhase = () => page.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem('sound-edits') ?? '{}')['effects.phase']))
    await open('sound.html')
    const copy = button('Скопировать все изменения')
    await copy.click()
    await page.getByText('Изменений нет', { exact: true }).waitFor()
    requireThat(await copy.count() === 1, 'Статус копирования не должен менять подпись кнопки.')
    await button('Смена сцены').click()
    await page.getByRole('img', { name: /^Форма звука:/ }).waitFor()
    await button('Добавить слой').click()
    const added = (await page.getByText('Слой 2', { exact: true }).count()) === 1
    const recipe = await storedPhase()
    requireThat(added && recipe, 'Добавленный слой должен отображаться и сохраняться.')
    await page.reload()
    await button('Смена сцены изменён').click()
    requireThat(await page.getByText('Слой 2', { exact: true }).count() === 1, 'Добавленный слой должен пережить перезагрузку.')
    // Синтетический WAV, моно, восемь отсчётов.
    const wav = Buffer.from('UklGRiwAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQgAAACAkJyQgHBkcA==', 'base64')
    await page.getByLabel('Подставить файл').setInputFiles({ name: 'preview.wav', mimeType: 'audio/wav', buffer: wav })
    await page.getByText(/Сейчас звучит файл preview[.]wav/).waitFor()
    await page.locator('label').filter({ hasText: 'Громкость файла' }).getByRole('slider').press('ArrowLeft')
    requireThat(await storedPhase() === recipe, 'Временный WAV заменил сохранённый рецепт.')
    await button('Нажатие кнопки').click()
    await button('Добавить слой').click()
    await page.reload()
    await button('Смена сцены изменён').click()
    requireThat(await storedPhase() === recipe && await page.getByText('Слой 2', { exact: true }).count() === 1,
      'После подстановки WAV и правки другого звука должен восстановиться прежний рецепт.')
    await button('Вернуть как было').click()
    requireThat(!await storedPhase() && await page.getByText('Слой 2', { exact: true }).count() === 0, 'Сброс должен удалить добавленный слой и сохранённую правку.')
    await button('Фон охоты').click()
    await button('Остановить').click()
    await button('Послушать').waitFor()
    return { copyStatus: true, edited: true, persisted: true, temporaryWav: true, reset: true, backgroundStopped: true }
  }],
  ...[
    { id: 'V4-corrupt-storage', raw: '{' },
    { id: 'V4-invalid-storage', raw: '{"effects.phase":{"layers":[{"source":"noise","gain":"громко","attack":0.12,"decay":0.35}]}}' },
  ].map(({ id, raw }) => [id, ['sound.html', 'Повреждённые настройки', 'Перезагрузка', 'Смена сцены'], async ({ page, open }) => {
    await open('sound.html')
    await page.getByRole('heading', { name: 'Звуки игры' }).waitFor()
    await page.evaluate((value) => localStorage.setItem('sound-edits', value), raw)
    await page.reload()
    await page.getByText('Настройки звука повреждены. Используются исходные звуки.', { exact: true }).waitFor()
    const buttons = await page.getByRole('navigation', { name: 'Звуки' }).getByRole('button').count()
    requireThat(buttons === 21, 'Повреждённая настройка должна открыть редактор с исходными звуками.')
    await page.getByRole('button', { name: 'Смена сцены', exact: true }).click()
    await page.getByRole('img', { name: /^Форма звука:/ }).waitFor()
    await page.getByText('Слой 1', { exact: true }).waitFor()
    return { warning: true, recovered: true, buttons }
  }]),
  ['V4-storage-denied', ['sound.html', 'Запрет доступа к хранилищу', 'Добавить слой', 'Перезагрузка'], async ({ page, open }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        get() { throw new DOMException('Хранилище недоступно', 'SecurityError') },
      })
    })
    await open('sound.html')
    await page.getByText('Не удалось прочитать настройки звука.', { exact: false }).waitFor()
    await page.getByRole('button', { name: 'Смена сцены', exact: true }).click()
    await page.getByRole('button', { name: 'Добавить слой', exact: true }).click()
    await page.getByText('Не удалось сохранить настройки звука.', { exact: false }).waitFor()
    await page.getByText('Слой 2', { exact: true }).waitFor()
    await page.reload()
    await page.getByRole('button', { name: 'Смена сцены', exact: true }).click()
    requireThat(await page.getByText('Слой 2', { exact: true }).count() === 0, 'Недоступное хранилище должно отбросить правку после перезагрузки.')
    return { readWarning: true, writeWarning: true, editable: true, originalAfterReload: true }
  }],
]

async function runCli(options) {
  let result
  try {
    result = await exec(process.execPath, ['src/cli/play.ts', ...options.map(String)], {
      cwd: root,
      env: { ...process.env, WALLETS_DIR: '/dev/null' },
      timeout: 15_000,
    })
  } catch (error) {
    const exit = Number.isInteger(error.code) ? ` (код ${error.code})` : ''
    throw new CheckFailure(`CLI не завершился успешно${exit}.`)
  }
  requireThat(result.stdout.includes('Расшифровка: сохранённая'), 'CLI не подтвердил сохранённый режим данных.')
  return result.stdout
}

async function checkHunt() {
  const stdout = await runCli(cliHunt)
  requireThat(/^── prologue · глазами: player[^\n]*\n\s*Зал суда · закрытые операции без установленной связи \[\?\?\?\?\]  \[\?\?\?\?\]$/m.test(stdout),
    'CLI должен показать зал суда и две закрытые операции в прологе.')
  const tries = [...stdout.matchAll(/^Осталось попыток: (\d+)$/gm)].map((match) => Number(match[1]))
  requireThat(tries.join(',') === '3,2,2,1,3,3,3', 'Неверная последовательность счётчиков попыток.')
  const duplicateRejected = /^Нельзя: такое письмо уже отправляли\.$/m.test(stdout)
  const exhausted = /^Попытки кончились\.\n\n── hunt:target2 /m.test(stdout)
  const linked = /^Засчитано: они тратили монеты вместе\.$/m.test(stdout) && /^   один владелец:/m.test(stdout)
  requireThat(duplicateRejected && exhausted && linked, 'CLI должен отклонить повтор, перейти ко второй цели и подтвердить общую пару.')
  requireThat(/^── end ·/m.test(stdout) && /^   Приговор: /m.test(stdout), 'После исчерпания попыток партия должна завершиться приговором.')
  return { exitCode: 0, tries, duplicateRejected, exhausted, linked, finished: true }
}

async function checkVisibleEvidence() {
  const stdout = await runCli(cliEvidence)
  const replies = stdout.split('\n').filter(line => line.startsWith('Не доказано:') || line.startsWith('Засчитано:'))
  requireThat(replies.length === 2 && replies[0] === 'Не доказано: в открытых операциях общего входа пока нет.'
    && replies[1] === 'Засчитано: они тратили монеты вместе.', 'Проверка пары до и после открытия должна объяснять пределы наблюдения.')
  const labels = [...stdout.matchAll(/^   T5 · .*? (A\d+) \+ (A\d+) →/gm)]
  requireThat(labels.length === 4 && labels.every(m => m[1] === 'A1' && m[2] === 'A4'),
    'Общий платёж T5 должен сохранять метки при раскрытии новых операций.')
  return { exitCode: 0, labelsStable: true, rechecked: true }
}

async function checkIncompleteCli() {
  try {
    await exec(process.execPath, ['src/cli/play.ts', '1'], { cwd: root, env: { ...process.env, WALLETS_DIR: '/dev/null' }, timeout: 15_000 })
  } catch (error) {
    requireThat(error.code === 1 && error.stderr.trim() === 'Ответы закончились до конца игры.' && !/^── end ·/m.test(error.stdout), 'После исчерпания очереди CLI должен объяснить отказ и завершиться кодом 1.')
    return { exitCode: 1, finished: false }
  }
  throw new CheckFailure('Неполная очередь ошибочно принята за завершённую партию.')
}

async function checkEnding({ id, options, years, ending }) {
  const stdout = await runCli([...cliPrologue, ...options])
  const phases = [...stdout.matchAll(/^── ([a-z0-9:]+) ·/gm)].map((match) => match[1])
  const tail = phases.slice(-3).join(',')
  requireThat(tail === 'defense,court,end' && /^Что тебя выдало:$/m.test(stdout), 'CLI должен пройти защиту, суд и показать финальный разбор.')
  const verdicts = [...stdout.matchAll(/^   Приговор: (.+)$/gm)].map((match) => match[1])
  requireThat(verdicts.length === 2 && verdicts.every((verdict) => verdict === `${years}. ${ending}`), 'Приговор должен совпасть с ожидаемым в суде и финале.')
  requireThat((stdout.match(/^Ключ показал, что это ложь\.$/gm)?.length ?? 0) === Number(id === 'caught'), 'CLI должен показать ответ на возражение ровно в нужном проходе.')
  requireThat((stdout.match(/^Верно\.$/gm)?.length ?? 0) === 2 && /^   \?\?\?\? без связей: 2$/m.test(stdout), 'Ожидались два верных письма и закрытые узлы.')
  if (id === 'closed') {
    requireThat((stdout.match(/осталось у игрока 0\.00217 TAZ(?:\n|$)/g)?.length ?? 0) === 3, 'CLI должен сохранить точный остаток 0.00217 TAZ.')
    requireThat(stdout.includes('Без возражения при тех же письмах и решениях — 3 г.')
      && stdout.includes('С этими письмами другие решения не сократили бы этот срок.'), 'Финал должен объяснить отсутствие более короткого срока.')
  }
  if (id === 'pair-second') {
    requireThat(stdout.includes('Без возражения при тех же письмах и решениях — 9 г.')
      && stdout.includes('«Всё сразу» мог сократить срок без возражения до 3 г.'), 'Разбор должен считать от 9 лет без возражения, а не от приговора в 7 лет.')
  }
  const pair = id.startsWith('pair-')
  if (pair) {
    const labels = [...stdout.matchAll(/^  [23]\. Спрятано и выведено почти одинаково \((.+ ~ .+)\)$/gm)]
    requireThat(labels.length === 2 && labels[0][1] !== labels[1][1], 'Одинаковые улики должны различаться парой узлов.')
  }
  return { exitCode: 0, phases, years, ending: pair ? 'needless' : id === 'caught' ? 'full' : id, caught: id === 'caught' }
}

const args = process.argv.slice(2)
const groups = new Map([['--trail', trail], ['--choices', choices], ['--hearing', hearing], ['--window', crossing], ['--hunts', hunts], ['--replay', replay], ['--casefall', casefall], ['--afterword', afterword]])
const doctorOnly = args[0] === '--doctor'
if (args.length > 1 || args.length === 1 && !doctorOnly && !groups.has(args[0])) {
  console.error('Использование: pnpm verify [--doctor | ' + [...groups.keys()].join(' | ') + ']')
  process.exit(2)
}
const subset = groups.get(args[0]) ?? null
const report = { mode: args[0]?.slice(2) ?? 'smoke', checks: [] }
const outDir = join(root, '.quality', 'verify')
await mkdir(outDir, { recursive: true })
const runDir = await mkdtemp(join(outDir, 'run-'))

async function record(id, actions, run) {
  try {
    const observation = await run()
    report.checks.push({ id, actions, status: 'passed', observation })
    console.log(`passed ${id}`)
    return true
  } catch (error) {
    const reason = error instanceof CheckFailure ? error.message : error.name === 'TimeoutError' ? 'Истекло время ожидания элемента или страницы.' : 'Сбой запуска, чтения или взаимодействия.'
    report.checks.push({ id, actions, status: 'failed', reason })
    console.error(`failed ${id} — ${reason}`)
    return false
  }
}

let host
let browser
const built = await record('launch', [prefix, 'Chromium'], async () => {
  host = await startServer()
  const playwright = await import('playwright').catch(() => null)
  requireThat(playwright, 'Playwright недоступен. Выполните pnpm install.')
  const { chromium } = playwright
  const system = '/usr/bin/chromium'
  const executablePath = process.env.CHROMIUM_PATH || (!existsSync(chromium.executablePath()) && existsSync(system) ? system : undefined)
  try {
    browser = await chromium.launch({ executablePath, headless: true })
  } catch {
    throw new CheckFailure('Chromium не запустился. Проверьте CHROMIUM_PATH или выполните pnpm exec playwright install chromium.')
  }
  return { path: prefix }
})
try {
  const ready = built && await record('doctor', ['index.html', 'check.html', 'sound.html'], () => withPage(browser, host.url, async ({ read, open, page }) => {
    await open('index.html')
    await page.locator('#continue').waitFor()
    const artwork = await page.evaluate(() => ['room', 'desk', 'portrait-marat', 'portrait-timur']
      .every(id => document.getElementById(id)?.naturalWidth > 0))
    requireThat(artwork, 'Не загрузились портреты или фон охоты под вложенным путём.')
    const result = await read('check.html')
    requireThat(result.live === false && result.same === null && Number.isInteger(result.notes) && result.notes > 0 && result.runs === 76, 'Ожидались сохранённые данные без сверки живой расшифровки и 76 маршрутов.')
    await open('sound.html')
    await page.getByRole('heading', { name: 'Звуки игры' }).waitFor()
    const styled = await page.evaluate(() => [...document.querySelectorAll('link[rel~="stylesheet"]')]
      .every(link => link.sheet?.cssRules.length > 0))
    requireThat(styled, 'Редактор звуков не загрузил внешние стили. Проверьте путь и тип text/css.')
    return { live: false, same: null, notes: result.notes, routes: result.runs, prologueReady: true, artwork, soundEditorReady: true, servedSha256: host.fingerprint() }
  }))
  if (subset) {
    for (const [id, actions, run, options] of subset) {
      if (ready) await record(id, actions, () => withPage(browser, host.url, run, options))
      else report.checks.push({ id, actions, status: 'blocked', reason: 'Сборка не прошла диагностику.' })
    }
  } else if (!doctorOnly) {
    const release = ['dist', `${prefix}debug.html`]
    const devActions = ['Vite', 'Свободный порт на 127.0.0.1']
    const devChecks = [
      ['V5-debug', debugActions(phases), verifyDebug],
      ['V5-debug-retry', ['debug.html', 'HTTP 503 для data/ledger.json', 'Повторить загрузку'], verifyDebugRetry],
      ['V6-autosave', ['check.html?scene=prologue', 'Локальный импорт web/game-save.ts', 'Начало охоты', 'Неподтверждённая пара', 'Старый клик', 'Открытие адреса', 'Перезагрузка'], verifyAutosave],
    ]
    if (ready) {
      for (const [id, actions, verify, options] of webChecks) await record(id, actions, () => withPage(browser, host.url, verify, options))
      await record('V5-debug-release', release, () => withPage(browser, host.url, ({ page }) => verifyDebugRelease(root, page, host.url, requireThat)))
      await record('dev-server', devActions, () => withDevServer(root, requireThat, async (url) => {
        for (const [id, actions, run] of devChecks) await record(id, actions, () => run({ url, browser, phases, withPage, requireThat }))
        return { stopped: true }
      }))
    } else {
      for (const [id, actions] of [...webChecks, ['V5-debug-release', release], ['dev-server', devActions], ...devChecks]) {
        report.checks.push({ id, actions, status: 'blocked', reason: 'Браузер или сборка не прошли запуск и диагностику.' })
      }
    }
    await record('V1-cli', ['WALLETS_DIR=/dev/null', 'pnpm play', cliHunt], checkHunt)
    await record('V1-cli-evidence', ['WALLETS_DIR=/dev/null', 'pnpm play', cliEvidence], checkVisibleEvidence)
    await record('V1-cli-incomplete', ['WALLETS_DIR=/dev/null', 'pnpm play', [1]], checkIncompleteCli)
    for (const ending of cliEndings) {
      await record(`V3-cli-${ending.id}`, ['WALLETS_DIR=/dev/null', 'pnpm play', [...cliPrologue, ...ending.options]], () => checkEnding(ending))
    }
  }
} finally {
  await record('cleanup', ['Закрыть Chromium', 'Остановить HTTP-сервер'], async () => {
    try {
      await browser?.close()
    } finally {
      if (host) await new Promise((done, fail) => host.server.close((error) => error ? fail(error) : done()))
    }
    return { stopped: true }
  })
  report.status = report.checks.some((check) => check.status === 'failed') ? 'failed' : 'passed'
  const file = join(runDir, 'report.json')
  await writeFile(file, JSON.stringify(report, null, 2) + '\n')
  console.log(`${report.status} — ${file}`)
  if (report.status === 'failed') process.exitCode = 1
}
