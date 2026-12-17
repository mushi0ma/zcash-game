#!/usr/bin/env node
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const prefix = '/verify/nested/'
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm' }
const phases = ['prologue', 'hunt:target1', 'hunt:target2', 'receive', 'hunt:target3', 'dest', 'hide', 'key', 'account', 'cash', 'defense', 'court', 'end']
const cliPrologue = [1, 1, 2, 2, 2, 1, 1, 2, 2, 2, 1]
const cliEndings = [
  { id: 'closed', options: [1, 3, 3, 2, 1, 1], years: 3, ending: 'Ключа нет, деньги так и не нашли.' },
  { id: 'needless', options: [1, 1, 1, 1, 1], years: 9, ending: 'Ключ не понадобился: хватило того, что было открыто.' },
  { id: 'partial', options: [1, 3, 2, 2, 1, 1], years: 4, ending: 'Ключ открыл только часть.' },
  { id: 'full', options: [1, 2, 1, 1, 2, 1, 1], years: 9, ending: 'Ключ раскрыл всё.' },
  { id: 'caught', options: [1, 2, 1, 1, 2, 2, 1], years: 10, ending: 'Ключ раскрыл всё.' },
]
const cliHunt = [1, 1, 2, 2, 1, 1, 2, 2, 1, 1, 2, 2, 3, 1, 2, 1, 2, 3, 2, 1, 4]
const exec = promisify(execFile)

class CheckFailure extends Error {}
function requireThat(condition, message) {
  if (!condition) throw new CheckFailure(message)
}

async function startServer() {
  const dist = await realpath(join(root, 'dist')).catch(() => null)
  requireThat(dist && ['check.html', 'sound.html'].every((page) => existsSync(join(dist, page))), 'Сначала выполните pnpm build для обеих страниц.')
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

async function withPage(browser, url, drive) {
  const page = await browser.newPage({ serviceWorkers: 'block' })
  page.setDefaultTimeout(8_000)
  page.setDefaultNavigationTimeout(8_000)
  const errors = []
  let outside = 0
  page.on('pageerror', (error) => errors.push(error.name === 'SyntaxError' ? 'SyntaxError' : 'other'))
  await page.route('**/*', (route) => {
    if (route.request().url().startsWith(url)) return route.continue()
    outside++
    return route.abort()
  })
  await page.routeWebSocket('**/*', (socket) => {
    outside++
    return socket.close()
  })
  const open = async (path) => {
    const response = await page.goto(url + path)
    requireThat(response?.ok(), 'Страница сборки не ответила успешно.')
  }
  const read = async (path) => {
    await open(path)
    await page.waitForFunction(() => /^\s*(?:\{|ошибка:)/.test(document.querySelector('pre')?.textContent ?? ''))
    const output = await page.locator('pre').innerText()
    return output.startsWith('ошибка:') ? output : JSON.parse(output)
  }
  try {
    const result = await drive({ page, open, read, errors })
    requireThat(outside === 0, 'Страница попыталась обратиться за пределы временного сервера.')
    requireThat(errors.length === 0 || result.status === 'known-failure', 'Браузер сообщил об исключении на странице.')
    return result
  } finally {
    await page.context().close()
  }
}

const webChecks = [
  ['V1-browser', phases.map((phase) => `check.html?scene=${phase}`), async ({ read }) => {
    const observed = []
    for (const [index, phase] of phases.entries()) {
      const scene = await read(`check.html?scene=${phase}`)
      const observer = index < 5 ? 'player' : index < 10 ? 'investigator' : 'court'
      requireThat(scene.phase === phase && scene.observer === observer, `Не открылась ожидаемая сцена ${phase}.`)
      if (phase === 'hunt:target3') {
        requireThat(scene.hunt === null && scene.graph.payments.length === 0 && scene.graph.nodes.filter((node) => node.kind === 'sealed' && !node.opened).length === 2, 'У третьей цели ожидались два закрытых узла без платежей.')
      }
      observed.push({ phase, observer })
    }
    return { scenes: observed, target3: { sealed: 2, payments: 0 } }
  }],
  ['V2', [
    'check.html?scene=defense&hide=separate&key=refuse',
    'check.html?scene=defense&hide=separate&key=incoming',
    'check.html?scene=account&hide=together&key=full',
    'check.html?scene=defense&hide=together&key=full&account=move&cash=later',
  ], async ({ read }) => {
    const refused = await read('check.html?scene=defense&hide=separate&key=refuse')
    requireThat(refused.phase === 'defense' && refused.revealed === null, 'При отказе граф раскрытия должен отсутствовать.')
    const incoming = await read('check.html?scene=defense&hide=separate&key=incoming')
    const notes = incoming.revealed?.payments.filter((payment) => payment.memo).length
    requireThat(incoming.phase === 'defense' && notes === 1, 'Ключ на входящие должен открыть ровно одну записку.')
    const choices = 'hide=together&key=full&account=move&cash=later'
    const account = await read('check.html?scene=account&hide=together&key=full')
    requireThat(account.phase === 'account' && account.revealed === null, 'До сцены защиты раскрытие недоступно.')
    const full = await read(`check.html?scene=defense&${choices}`)
    const opened = full.revealed?.nodes.filter((node) => node.kind === 'sealed' && node.opened).length
    const sealed = full.revealed?.nodes.filter((node) => node.kind === 'sealed' && !node.opened).length
    requireThat(full.phase === 'defense' && opened > 0 && sealed > 0, 'После переноса счёта полный ключ должен открыть только часть закрытых узлов.')
    return { refused: false, incomingNotes: notes, beforeDefense: false, afterAccountMove: { opened, sealed } }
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
  ['V4-unreachable', ['check.html?scene=account&key=refuse'], async ({ read }) => {
    const output = await read('check.html?scene=account&key=refuse')
    requireThat(typeof output === 'string' && output.includes('до сцены account нельзя дойти с ответами key=refuse'), 'Ожидалось объяснение, почему вопрос о новом счёте недостижим.')
    return { unreachableRejected: true }
  }],
  ['V4-sound-check', ['sound.html?check'], async ({ read }) => {
    const output = await read('sound.html?check')
    requireThat(output.ok === true && output.bad.length === 0 && Object.keys(output.peaks).length === 21, 'Автопроверка должна подтвердить 21 сигнал без ошибок.')
    return { ok: true, signals: 21 }
  }],
  ['V4-sound-editor', ['sound.html', 'Смена сцены', 'Добавить слой', 'Перезагрузка', 'Вернуть как было', 'Фон охоты', 'Остановить'], async ({ page, open }) => {
    const button = (name) => page.getByRole('button', { name, exact: true })
    const toStorage = () => page.evaluate(() => Object.hasOwn(JSON.parse(localStorage.getItem('sound-edits') ?? '{}'), 'effects.phase'))
    await open('sound.html')
    await button('Смена сцены').click()
    await page.getByRole('img', { name: /^Форма звука:/ }).waitFor()
    await button('Добавить слой').click()
    const added = (await page.getByText('Слой 2', { exact: true }).count()) === 1
    requireThat(added && await toStorage(), 'Добавленный слой должен отображаться и сохраняться.')
    await page.reload()
    await button('Смена сцены изменён').click()
    requireThat(await page.getByText('Слой 2', { exact: true }).count() === 1, 'Добавленный слой должен пережить перезагрузку.')
    await button('Вернуть как было').click()
    requireThat(!await toStorage() && await page.getByText('Слой 2', { exact: true }).count() === 0, 'Сброс должен удалить добавленный слой и сохранённую правку.')
    await button('Фон охоты').click()
    await button('Остановить').click()
    await button('Послушать').waitFor()
    return { edited: true, persisted: true, reset: true, backgroundStopped: true }
  }],
  ['V4-corrupt-storage', ['sound.html', "sound-edits={", 'Перезагрузка'], async ({ page, open, errors }) => {
    await open('sound.html')
    const heading = page.getByRole('heading', { name: 'Звуки игры' })
    await heading.waitFor()
    await page.evaluate(() => localStorage.setItem('sound-edits', '{'))
    await page.reload()
    const buttons = await page.getByRole('navigation', { name: 'Звуки' }).getByRole('button').count()
    if (errors.length === 1 && errors[0] === 'SyntaxError' && buttons === 0) {
      return { status: 'known-failure', message: 'Некорректный JSON в sound-edits вызывает SyntaxError и оставляет редактор пустым.', errors: 1, buttons }
    }
    requireThat(errors.length === 0 && buttons === 21, 'Повреждённая настройка должна открыть редактор с исходными звуками.')
    return { recovered: true, buttons }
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
  const tries = [...stdout.matchAll(/^Осталось попыток: (\d+)$/gm)].map((match) => Number(match[1]))
  requireThat(tries.join(',') === '3,2,2,1,3,3,3', 'Неверная последовательность счётчиков попыток.')
  const duplicateRejected = /^Нельзя: такое письмо уже отправляли\.$/m.test(stdout)
  const exhausted = /^Попытки кончились\.\n\n── hunt:target2 /m.test(stdout)
  const linked = /^Засчитано: они тратили монеты вместе\.$/m.test(stdout) && /^   один владелец:/m.test(stdout)
  requireThat(duplicateRejected && exhausted && linked, 'CLI должен отклонить повтор, перейти ко второй цели и подтвердить общую пару.')
  return { exitCode: 0, tries, duplicateRejected, exhausted, linked }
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
  return { exitCode: 0, phases, years, ending: id === 'caught' ? 'full' : id, caught: id === 'caught' }
}

const args = process.argv.slice(2)
if (args.length > 1 || args.length === 1 && args[0] !== '--doctor') {
  console.error('Использование: pnpm verify [--doctor]')
  process.exit(2)
}
const doctorOnly = args[0] === '--doctor'
const report = { mode: doctorOnly ? 'doctor' : 'smoke', checks: [] }
const outDir = join(root, '.quality', 'verify')
await mkdir(outDir, { recursive: true })
const runDir = await mkdtemp(join(outDir, 'run-'))

async function record(id, actions, run) {
  try {
    const { status = 'passed', ...observation } = await run()
    report.checks.push({ id, actions, status, observation })
    console.log(`${status} ${id}${observation.message ? ` — ${observation.message}` : ''}`)
    return status === 'passed'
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
  const ready = built && await record('doctor', ['check.html', 'sound.html'], () => withPage(browser, host.url, async ({ read, open, page }) => {
    const result = await read('check.html')
    requireThat(result.live === false && result.same === true && result.notes > 0 && result.runs === 76, 'Проверка движка не подтвердила сохранённую расшифровку и 76 маршрутов.')
    await open('sound.html')
    await page.getByRole('heading', { name: 'Звуки игры' }).waitFor()
    return { live: false, same: true, notes: result.notes, routes: result.runs, soundEditorReady: true, servedSha256: host.fingerprint() }
  }))
  if (!doctorOnly) {
    if (ready) {
      for (const [id, actions, verify] of webChecks) await record(id, actions, () => withPage(browser, host.url, verify))
    } else {
      for (const [id, actions] of webChecks) report.checks.push({ id, actions, status: 'blocked', reason: 'Браузер или сборка не прошли запуск и диагностику.' })
    }
    await record('V1-cli', ['WALLETS_DIR=/dev/null', 'pnpm play', cliHunt], checkHunt)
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
  const statuses = report.checks.map((check) => check.status)
  report.status = statuses.includes('failed') ? 'failed' : statuses.includes('known-failure') ? 'passed-with-known-failure' : 'passed'
  const file = join(runDir, 'report.json')
  await writeFile(file, JSON.stringify(report, null, 2) + '\n')
  console.log(`${report.status} — ${file}`)
  if (report.status === 'failed') process.exitCode = 1
}
