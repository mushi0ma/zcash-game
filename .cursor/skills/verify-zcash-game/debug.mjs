import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

const pageName = 'debug.html'
const defensePath = `${pageName}?scene=defense&receive=fresh&dest=drop&hide=together&key=full&account=stay&cash=later`
const saveKeys = ['zcash-game-save-v1', 'zcash-game-save-v2']
const legacy = JSON.stringify({ phase: 'prologue', choices: {}, wrong: { target1: [], target2: [] }, board: { opened: [], linked: [] }, dispute: null }, null, 2)

export function debugActions(phases) {
  return [pageName, ...phases.map((phase) => `${pageName}?scene=${phase}`), defensePath,
    'Боковая панель и узкий экран', 'Узел и таблица графа', 'View', 'Параметры', 'Раскрытие', 'Обвинения', 'Сравнить защиты', 'Оспорить', 'Назад', 'Вперёд', 'Промолчать', 'С начала', 'Дальше', 'Открыть адрес',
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

export async function withDevServer(root, requireThat, drive) {
  const { createServer } = await import('vite')
  const server = await createServer({ root, logLevel: 'silent', server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } })
  try {
    await server.listen()
    const address = server.httpServer?.address()
    requireThat(address && typeof address === 'object' && address.address === '127.0.0.1', 'Vite не открыл временный порт на loopback.')
    return await drive(`http://127.0.0.1:${address.port}/`)
  } finally {
    await server.close()
  }
}

export async function verifyDebug({ url, browser, phases, withPage, requireThat }) {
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
      await controls('exchange').click()
      await controls('export').click()
      await waitText(page, '#notice', 'История экспортирована')
      const example = await controls('example').inputValue()
      const saved = JSON.parse(example)
      await page.keyboard.press('Escape')
      await controls('transfer').waitFor({ state: 'hidden' })
      requireThat(Object.keys(saved).sort().join(',') === 'actions,dataset,version' && Array.isArray(saved.actions), 'Пример должен содержать версию, отпечаток данных и список действий.')
      return example
    }
    const requireSaves = async (expected) => {
      const actual = await readSaves(page)
      requireThat(actual.every((value, index) => value === expected[index]), 'Песочница изменила игровое сохранение.')
    }

    await open(pageName)
    await phaseIs('prologue')
    await controls('actions').getByText('Зал суда', { exact: true }).waitFor()
    await controls('actions').getByText('Две независимые закрытые операции', { exact: true }).waitFor()
    requireThat(await controls('diagram').locator('.operation').filter({ hasText: /sealed-[12].*Закрыто/ }).count() === 2
      && await controls('diagram').locator('.edges,button').count() === 0, 'В прологе должны быть только две закрытые операции без графа.')
    const initial = await digest()
    await requireSaves([null, null])
    const seeds = [legacy, JSON.stringify(JSON.parse(await exportExample()), null, 2)]
    await requireSaves([null, null])
    await page.evaluate(({ keys, seeds }) => keys.forEach((key, index) => localStorage.setItem(key, seeds[index])), { keys: saveKeys, seeds })

    await controls('routes').getByRole('button', { name: /Цель 2/ }).click()
    await phaseIs('hunt:target2')
    const beforeInspect = await digest()
    const diagram = controls('diagram')
    requireThat(await diagram.getByRole('button').count() === 4 && await diagram.locator('.edges path').count() === 5,
      'На доске второй цели ожидаются четыре узла и пять платежей.')
    await diagram.getByRole('button').first().click()
    requireThat(await controls('facts').isVisible() && await controls('filter').inputValue() !== ''
      && await controls('graph').getByText('Узлы · 1', { exact: true }).isVisible(), 'Выбор узла должен отфильтровать список.')
    await page.getByRole('button', { name: 'View', exact: true }).click()
    requireThat(await controls('after').isVisible() && JSON.parse(await controls('after').innerText()).phase === 'hunt:target2'
      && await digest() === beforeInspect, 'Просмотр узла и снимков должен сохранить кадр.')
    const names = () => controls('left').locator('option').allTextContents()
    const labels = await names()
    requireThat(labels.map(label => label.split(' ')[0]).join() === 'A1,A2,A3,A4'
      && (await controls('actions').textContent()).includes('T5 · ')
      && await diagram.locator('.vertex').filter({ hasText: /^A4/ }).count() === 1, 'Обозначения на доске и в действиях должны совпадать.')
    await page.getByRole('button', { name: 'Граф', exact: true }).click()
    await controls('filter').fill('T5')
    requireThat(await controls('graph').getByText('Переводы · 1', { exact: true }).isVisible()
      && await controls('graph').getByText('Входы A1 + A4', { exact: true }).isVisible(),
      'На T5 один перевод с двумя входами A1 и A4.')
    const checkPair = async (message) => {
      await controls('left').selectOption({ label: labels[3] })
      await controls('right').selectOption({ label: labels[1] })
      await controls('link').click()
      requireThat((await controls('events').textContent()).includes(message)
        && (await controls('attack').textContent()).includes('осталось 3'), 'Проверка пары A4 и A2 должна учитывать только открытые операции и сохранить три попытки.')
    }
    await checkPair('В открытых операциях общего входа пока нет')
    await controls('address').selectOption({ label: labels[3] })
    await controls('open').click()
    requireThat((await names()).slice(0, 4).join() === labels.join(), 'Открытие адреса изменило метки на доске.')
    await checkPair('Общий вход подтверждён')
    await page.setViewportSize({ width: 320, height: 680 })
    await controls('jump').selectOption('defense')
    await phaseIs('defense')
    requireThat(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'На узком экране панель выходит за пределы страницы.')
    await page.setViewportSize({ width: 1280, height: 800 })

    for (const [index, phase] of phases.entries()) {
      await open(`${pageName}?scene=${phase}`)
      await phaseIs(phase)
      const observer = index < 5 ? 'Игрок' : index < 10 ? 'Следствие' : 'Суд'
      const status = (await controls('status').innerText()).trim()
      requireThat(status.includes(observer) && await page.getByText('recorded', { exact: true }).isVisible()
        && await controls('routes').locator('[aria-current=true]').getAttribute('value') === phase, `Строка разработчика не подтвердила фазу, наблюдателя и режим для ${phase}.`)
      await requireSaves(seeds)
    }

    await open(`${pageName}?scene=defense&key=refuse`)
    await phaseIs('defense')
    requireThat(await controls('reveal').isDisabled(), 'При отказе в ключе переключатель раскрытия должен быть недоступен.')
    await open(defensePath)
    await phaseIs('defense')
    const beforeDefense = await digest()
    const publicLinks = Number(await controls('link-count').innerText())
    const hiddenClue = '4'
    const publicOnly = () => controls('app').evaluate(app => !app.outerHTML.includes('wallet:player'))
    const checkHidden = async () => {
      requireThat(await controls('dispute').inputValue() === hiddenClue
        && await publicOnly() && !await controls('filter').inputValue() && !await controls('path').textContent() && !await diagram.locator('.marked').count(),
      'Пятая улика должна оставаться выбранной без скрытого узла в DOM и без подсветки.')
    }
    await controls('dispute').selectOption(hiddenClue)
    await checkHidden()
    await controls('reveal').check()
    requireThat((await controls('path').textContent()).includes('wallet:player')
      && await diagram.locator('.edges .marked').count() > 0, 'Раскрытие должно показать связь выбранной улики.')
    await diagram.locator('button[title$="wallet:player"]').click()
    requireThat(await controls('filter').inputValue() === 'wallet:player', 'Фильтр должен показывать выбранный раскрытый счёт.')
    await controls('reveal').uncheck()
    await checkHidden()
    await controls('challenge').click()
    await phaseIs('court')
    requireThat((await controls('events').textContent()).includes('Возражение · weak') && await publicOnly(),
      'Возражение должно применить пятую улику и сохранить публичный режим для обоих снимков.')
    await controls('back').click()
    await phaseIs('defense')
    await waitText(page, '#digest', beforeDefense)
    requireThat(await publicOnly(), 'Возврат в защиту оставил скрытый узел в панели.')

    await open(defensePath)
    await phaseIs('defense')
    const showCharge = async () => {
      await page.getByRole('button', { name: 'Обвинения', exact: true }).click()
      await controls('verdict').getByRole('button', { name: 'Показать', exact: true }).first().click()
      requireThat(await controls('facts').isVisible() && await diagram.locator('.marked').count() > 0, 'Путь должен выделяться на доске.')
    }
    await showCharge()
    requireThat(!await controls('reveal').isChecked() && await publicOnly(), 'Подсветка эпизода сама включила раскрытие.')
    await controls('reveal').check()
    requireThat(Number(await controls('link-count').innerText()) > publicLinks, 'Граф и счётчики должны отразить раскрытие.')
    await showCharge()
    await controls('reveal').uncheck()
    requireThat(Number(await controls('link-count').innerText()) === publicLinks && await digest() === beforeDefense && await publicOnly(),
      'Повторное скрытие должно вернуть исходную проекцию без игрового хода.')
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
    await controls('continue').click()
    await phaseIs('end')
    const baseline = JSON.parse(await controls('after').textContent()).yearsWithoutDispute
    requireThat(Number.isInteger(baseline) && (await controls('verdict').textContent()).includes('Без возражения при тех же письмах и решениях — ' + baseline + ' г.'),
      'Разбор в панели должен показывать срок при молчании.')

    await controls('reset').click()
    await phaseIs('prologue')
    await waitText(page, '#digest', initial)
    await controls('continue').click()
    await phaseIs('hunt:target1')
    await controls('open').click()
    await controls('events').filter({ hasText: 'Открыт адрес на доске' }).waitFor()
    await controls('settings').click()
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
        if (!await field.isVisible()) await clean.locator('#exchange').click()
        await field.fill(value)
        await submit()
        await waitText(clean, '#notice', notice)
        requireThat((await clean.locator('#digest').innerText()).trim() === challenged && await clean.locator('#history').innerText() === challengedHistory, 'Отказ импорта должен оставить View и историю прежними.')
      }
      await clean.locator('#exchange').click()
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
    return { scenes: phases.length, source: 'recorded', comparedDefenses: 2, challengeYearsDelta: 1, historyReplay: true, openedAddressEvent: true,
      restoredView: true, invalidImportRejected: true, htmlRendered: false, savesUnchanged: 2 }
  }, { allowLocalWebSocket: true })
}

export function verifyDebugRetry({ url, browser, withPage, requireThat }) {
  return withPage(browser, url, async ({ page, open }) => {
    const ledger = new URL('data/ledger.json', url)
    const isLedger = (requested) => requested.origin === ledger.origin && requested.pathname === ledger.pathname
    let failures = 0
    await page.route(isLedger, (route) => {
      failures++
      return route.fulfill({ status: 503 })
    }, { times: 1 })

    await open(pageName)
    const retry = page.locator('#retry')
    await retry.waitFor({ state: 'visible' })
    await page.getByText('Не удалось загрузить игровые данные. Проверьте доступ к файлам.', { exact: true }).waitFor()
    requireThat(await page.locator('#app').isHidden(), 'После отказа загрузки панель должна оставаться скрытой.')

    await Promise.all([
      page.waitForResponse((response) => isLedger(new URL(response.url())) && response.status() === 200),
      retry.click(),
    ])
    await page.locator('#phase').filter({ hasText: /^prologue$/ }).waitFor()
    await retry.waitFor({ state: 'hidden' })
    requireThat(failures === 1 && await page.locator('#app').isVisible()
      && (await page.locator('#notice').textContent()).trim() === '', 'После успешного повтора ожидается пролог без ошибки и кнопки повтора.')
    return { failedRequests: failures, recoveredPhase: 'prologue', retryHidden: true, noticeCleared: true }
  }, { allowLocalWebSocket: true })
}

export function verifyAutosave({ url, browser, withPage, requireThat }) {
  const readGame = (page, advance) => page.evaluate(async ({ advance, saveKeys }) => {
    const [{ loadData }, { openGame }] = await Promise.all([import('/src/web/data.ts'), import('/src/web/game-save.ts')])
    let writes = 0
    const game = openGame(await loadData(), () => ({
      getItem: key => localStorage.getItem(key),
      setItem(key, value) {
        writes++
        localStorage.setItem(key, value)
      },
    }))
    const before = game.current()
    const beforeSave = localStorage.getItem(saveKeys[1])
    let feedback = false
    if (advance) {
      const turn = game.dispatch({ type: 'continue' }, before.revision)
      const { opened, payees } = turn.view.hunt
      const b = payees[0].address
      const pair = game.dispatch({ type: 'link', a: opened[0], b }, turn.revision)
      const open = { type: 'open', address: b }
      const stale = game.dispatch(open, turn.revision)
      feedback = writes === 1 && pair.accepted && !pair.recorded && pair.status === 'saved'
        && pair.events.length === 1 && pair.events[0].type === 'link' && pair.events[0].proven === false
        && !stale.accepted && stale.reason === 'stale'
      const result = game.dispatch(open, pair.revision)
      feedback &&= result.accepted && result.recorded && result.view.hunt.opened.includes(b)
    }
    const current = game.current()
    const saved = localStorage.getItem(saveKeys[1])
    const hash = async (text) => {
      if (text === null) return null
      const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
      return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('')
    }
    return {
      initialPhase: before.view.phase, initialStatus: before.status, initiallySaved: beforeSave !== null,
      writes, feedback, phase: current.view.phase, status: current.status, opened: current.view.hunt?.opened.length,
      legacyMissing: localStorage.getItem(saveKeys[0]) === null,
      actions: saved === null ? null : JSON.parse(saved).actions.length,
      viewDigest: await hash(JSON.stringify(current.view)), saveDigest: await hash(saved),
    }
  }, { advance, saveKeys })
  return withPage(browser, url, async ({ page, open }) => {
    await open('check.html?scene=prologue')
    const played = await readGame(page, true)
    requireThat(played.initialPhase === 'prologue' && played.initialStatus === 'new' && !played.initiallySaved && played.legacyMissing, 'Игровой адаптер должен начать новую партию в чистом контексте.')
    requireThat(played.feedback && played.phase === 'hunt:target1' && played.status === 'saved'
      && played.writes === 2 && played.actions === 2 && played.saveDigest,
    'В v2 должны попасть только начало охоты и открытие адреса. Проверка пары и старый клик не пишут в хранилище.')

    await page.reload()
    const restored = await readGame(page, false)
    requireThat(restored.initiallySaved && restored.status === 'restored' && restored.phase === 'hunt:target1' && restored.legacyMissing
      && restored.writes === 0 && restored.actions === 2 && restored.opened === 2 && restored.viewDigest === played.viewDigest && restored.saveDigest === played.saveDigest,
    'Перезагрузка должна восстановить тот же View и сохранить прежние байты игровой записи.')
    return { started: 'prologue', saved: 'hunt:target1', restored: restored.phase, actions: restored.actions, writes: played.writes, sameView: true, sameSave: true }
  }, { allowLocalWebSocket: true })
}
