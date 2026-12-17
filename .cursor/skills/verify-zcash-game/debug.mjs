import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

const pageName = 'debug.html'
const defensePath = `${pageName}?scene=defense&receive=fresh&dest=drop&hide=together&key=full&account=stay&cash=later`
const saveKeys = ['zcash-game-save-v1', 'zcash-game-save-v2']
const legacy = JSON.stringify({ phase: 'prologue', choices: {}, wrong: { target1: [], target2: [] }, board: { opened: [], linked: [] }, dispute: null }, null, 2)

export function debugActions(phases) {
  return [pageName, ...phases.map((phase) => `${pageName}?scene=${phase}`), defensePath,
    'Выбор сцены', 'Сравнить защиты', 'Оспорить', 'Назад', 'Вперёд', 'Промолчать', 'С начала', 'Дальше',
    'Экспорт примера', 'Импорт в чистой вкладке', 'Мусорный импорт', 'HTML как входные данные', 'Сверка двух сохранений']
}

export async function verifyDebugRelease(root, page, url, requireThat) {
  const dist = join(root, 'dist')
  const paths = await readdir(dist, { recursive: true })
  requireThat(!paths.some((path) => /(?:^|[/\\])debug(?:[-./\\]|$)/i.test(path)), 'В dist попал файл отладочной панели.')
  for (const path of paths.filter((path) => /\.(?:html|js|mjs)$/.test(path))) {
    const text = await readFile(join(dist, path), 'utf8')
    requireThat(!text.includes('debug.html') && !(text.includes('comparison') && text.includes('example') && text.includes('dispute')), 'В релизной странице найдены элементы отладочной панели.')
  }
  const response = await page.request.get(url + pageName, { maxRedirects: 0 })
  requireThat(response.status() === 404, 'Сервер релизной сборки должен возвращать 404 для debug.html.')
  return { status: 404, debugFiles: 0 }
}

export async function verifyDebug({ root, browser, phases, withPage, requireThat }) {
  const { createServer } = await import('vite')
  const server = await createServer({ root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } })
  try {
    await server.listen()
    const address = server.httpServer?.address()
    requireThat(address && typeof address === 'object' && address.address === '127.0.0.1', 'Vite не открыл временный порт на loopback.')
    const url = `http://127.0.0.1:${address.port}/`
    const readSaves = (page) => page.evaluate((keys) => keys.map((key) => localStorage.getItem(key)), saveKeys)
    const waitText = (page, selector, text) => page.waitForFunction(([selector, text]) => document.querySelector(selector)?.textContent?.trim() === text, [selector, text])
    return await withPage(browser, url, async ({ page, open }) => {
      const phaseIs = (phase) => waitText(page, '#phase', phase)
      const controls = (id) => page.locator(`#${id}`)
      const digest = async () => {
        await page.locator('#digest').filter({ hasText: /[0-9a-f]{6,}/i }).waitFor()
        return (await controls('digest').innerText()).trim()
      }
      const exportExample = async () => {
        await controls('export').click()
        await waitText(page, '#notice', 'История экспортирована')
        const example = await controls('example').inputValue()
        const saved = JSON.parse(example)
        requireThat(Object.keys(saved).sort().join(',') === 'actions,dataset,version' && Array.isArray(saved.actions), 'Пример должен содержать версию, отпечаток данных и список действий.')
        return example
      }
      const requireSaves = async (expected) => {
        const actual = await readSaves(page)
        requireThat(actual.every((value, index) => value === expected[index]), 'Песочница изменила игровое сохранение.')
      }

      await open(pageName)
      await phaseIs('prologue')
      const initial = await digest()
      await requireSaves([null, null])
      const seeds = [legacy, JSON.stringify(JSON.parse(await exportExample()), null, 2)]
      await requireSaves([null, null])
      await page.evaluate(({ keys, seeds }) => keys.forEach((key, index) => localStorage.setItem(key, seeds[index])), { keys: saveKeys, seeds })

      for (const [index, phase] of phases.entries()) {
        await open(`${pageName}?scene=${phase}`)
        await phaseIs(phase)
        const observer = index < 5 ? 'player' : index < 10 ? 'investigator' : 'court'
        const status = (await controls('status').innerText()).trim()
        requireThat(status.includes(phase) && status.includes(observer) && status.includes('recorded'), `Строка разработчика не подтвердила фазу, наблюдателя и режим для ${phase}.`)
        await requireSaves(seeds)
      }

      await open(`${pageName}?scene=defense&key=refuse`)
      await phaseIs('defense')
      requireThat(await controls('reveal').isDisabled(), 'При отказе в ключе переключатель раскрытия должен быть недоступен.')
      await open(defensePath)
      await phaseIs('defense')
      const beforeDefense = await digest()
      const history = await controls('history').innerText()
      requireThat(history.trim() !== '', 'История должна показывать пройденные действия.')
      requireThat(await controls('reveal').isEnabled(), 'В суде с переданным ключом раскрытие должно быть доступно.')
      const disputes = await controls('dispute').locator('option').evaluateAll((options) => options
        .filter((option) => !option.disabled && option.value !== '')
        .map((option) => ({ value: option.value, text: option.textContent ?? '' })))
      requireThat(disputes.length > 0 && disputes.every(({ text }) => !/молчание|промолчать|ничего/i.test(text)), 'Выбор возражения должен содержать улики, а молчание должно быть отдельным действием.')
      await controls('dispute').selectOption(disputes[0].value)
      await controls('compare').click()
      const comparison = controls('comparison')
      await comparison.getByText('Молчание', { exact: true }).waitFor()
      await comparison.getByText('Возражение', { exact: true }).waitFor()
      await comparison.getByText(/^Изменение срока \+1 г\./).waitFor()
      requireThat(await digest() === beforeDefense && await controls('history').innerText() === history, 'Сравнение защит изменило основной ход песочницы.')
      await requireSaves(seeds)

      await controls('challenge').click()
      await phaseIs('court')
      const challenged = await digest()
      const challengedHistory = await controls('history').innerText()
      requireThat(challenged !== beforeDefense && challengedHistory !== history, 'Возражение должно добавить ход и изменить View.')
      const example = await exportExample()
      await controls('back').click()
      await phaseIs('defense')
      await waitText(page, '#digest', beforeDefense)
      await controls('forward').click()
      await phaseIs('court')
      await waitText(page, '#digest', challenged)
      await controls('back').click()
      await phaseIs('defense')
      await controls('silent').click()
      await phaseIs('court')
      requireThat(await digest() !== challenged, 'Молчание и выбранное возражение дали одинаковый View.')
      await requireSaves(seeds)

      await controls('reset').click()
      await phaseIs('prologue')
      await waitText(page, '#digest', initial)
      await controls('continue').click()
      await phaseIs('hunt:target1')
      await controls('scene').selectOption('receive')
      await controls('go').click()
      await phaseIs('receive')
      await requireSaves(seeds)

      await withPage(browser, url, async ({ page: clean, open: openClean }) => {
        await openClean(pageName)
        await waitText(clean, '#phase', 'prologue')
        const field = clean.locator('#example')
        const submit = () => clean.locator('#import').click()
        const reject = async (value, notice) => {
          await field.fill(value)
          await submit()
          await waitText(clean, '#notice', notice)
          requireThat((await clean.locator('#digest').innerText()).trim() === challenged && await clean.locator('#history').innerText() === challengedHistory, 'Отказ импорта должен оставить View и историю прежними.')
        }
        await field.fill(example)
        await submit()
        await waitText(clean, '#notice', 'История восстановлена')
        await waitText(clean, '#phase', 'court')
        await waitText(clean, '#digest', challenged)
        requireThat(await clean.locator('#history').innerText() === challengedHistory, 'Импорт должен восстановить ту же историю ходов.')
        await reject('{', 'Недопустимая история ходов')
        const html = '<b id="verify-injected">Проверка HTML</b>'
        await reject(JSON.stringify({ ...JSON.parse(example), dataset: html }), 'Другой набор данных')
        requireThat(await clean.locator('#verify-injected').count() === 0, 'Импорт создал HTML из текста примера.')
        requireThat((await readSaves(clean)).every((value) => value === null), 'Песочница создала игровое сохранение при импорте.')
      }, { allowLocalWebSocket: true })
      await requireSaves(seeds)
      return { scenes: phases.length, source: 'recorded', comparedDefenses: 2, challengeYearsDelta: 1, historyReplay: true,
        restoredView: true, invalidImportRejected: true, htmlRendered: false, savesUnchanged: 2 }
    }, { allowLocalWebSocket: true })
  } finally {
    await server.close()
  }
}
