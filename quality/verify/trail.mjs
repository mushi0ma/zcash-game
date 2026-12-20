import { verifyEnglishScreen } from './hunt.mjs'

const saveKey = 'zcash-game-save-v2'
// Партия 5477af9 после двух верных писем. Смена формата или набора данных требует проверки переноса.
const checkpoint = JSON.stringify({
  version: 2, dataset: '6c420ef72c824df5c1f3348a26f4b154e0f2f146414edc38f5d170e9c5dcacce',
  actions: [['continue'], ['attack', 1, 1, 1], ['attack', 0, 1, 1]],
})

const routes = [
  ['closed', 'fresh drop separate refuse later', 'silent', 'closed', 3, 217000],
  ['partial', 'fresh drop separate incoming later', 'silent', 'partial', 4, 217000],
  ['full', 'fresh drop together full stay later', 'silent', 'full', 9, 0],
  ['move', 'fresh drop together full move later', 'silent', 'partial', 5, 994000],
  ['public', 'same exchange public full', 'silent', 'needless', 9, 0],
  ['pair-first', 'fresh exchange separate refuse now', 0, 'needless', 9, 0],
  ['pair-second', 'fresh exchange separate refuse now', 1, 'needless', 7, 0],
  ['objection', 'same exchange together incoming now', 0, 'partial', 4, 1960000],
  ['silence', 'same exchange together incoming now', 'silent', 'needless', 8, 0],
]

export function trailChecks(requireThat) {
  const checks = routes.flatMap(([id, answers, reply, ending, years, kept]) => {
    const [receive, dest, hide, key, ...tail] = answers.split(' ')
    const choices = { dest, hide, key }
    for (const choice of tail) choices[choice === 'move' || choice === 'stay' ? 'account' : 'cash'] = choice
    const actions = ['v2', receive, 'hunt:target3', ...Object.values(choices), 'defense', reply, 'court', 'end', 'Перезагрузка']
    const route = { id, receive, choices, reply, ending, years, kept, narrow: id === 'full', reduced: id !== 'closed' }
    return [
      ['V8-' + id, actions, context => verifyTrail(context, requireThat, route)],
      ['V8-english-court-' + id, ['EN', ...actions], context => verifyTrail(context, requireThat, route, true)],
    ]
  })
  for (const [receive, dest] of [['same', 'drop'], ['fresh', 'exchange']]) {
    checks.push(['V8-english-' + receive, ['v2', 'EN', receive, 'Continue', 'Case file', 'RU → EN', dest, 'hide'],
      context => verifyTurning(context, requireThat, receive, dest), { mobile: true }])
  }
  for (const english of [false, true]) {
    for (const mobile of [false, true]) {
      const lang = english ? 'en' : 'ru'
      checks.push(['V8-chain-' + lang + (mobile ? '-touch' : '-mouse'),
        [lang, 'Цель 3', 'Ложная связь', 'Замена', 'Разбор', 'Сброс', 'Escape', mobile ? 'Пропуск' : 'Повтор', 'AQYL'],
        context => verifyChain(context, requireThat, english, mobile), { mobile }])
    }
  }
  const paths = [
    ['public', 'full', null, null],
    ['together', 'full', 'move', 'later'],
    ['separate', 'incoming', null, 'now'],
    ['together', 'refuse', null, 'later'],
  ]
  for (const [hide, key, account, cash] of paths) {
    const actions = ['v2', 'EN', hide, key, account, cash, 'defense'].filter(Boolean)
    checks.push(['V8-english-' + hide + '-' + key, actions,
      context => verifyEnglishChoices(context, requireThat, { hide, key, account, cash }), { mobile: true }])
  }
  return checks
}

async function verifyChain({ page, open }, requireThat, english, mobile) {
  const q = selector => page.locator(selector)
  const use = selector => mobile ? q(selector).tap() : q(selector).click()
  const pick = time => use('.chain-list button:has-text("' + time + '")')
  const saved = () => page.evaluate(key => localStorage.getItem(key), saveKey)
  await page.setViewportSize(mobile ? { width: 320, height: 568 } : { width: 1440, height: 900 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open('index.html')
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [saveKey, checkpoint])
  await page.reload()
  if (english) {
    await use('[data-turning-menu]')
    await use('#language-en')
    await page.keyboard.press('Escape')
  }
  await use('[data-choice=fresh]')
  const before = await saved()
  await use('[data-chain]')
  if (english) await verifyEnglishScreen(page, requireThat)
  const locked = await q('.chain-list button:has(.chain-locked)').innerText()
  requireThat(/fictional|вымышленные/i.test(await q('.chain-caption').innerText())
    && await q('.chain-check').isDisabled() && await q('[data-sealed]').count() === 2
    && !/→|TAZ/.test(locked),
    'У учебной цепочки пропала маркировка или раскрылись данные закрытой операции.')

  for (const time of ['21:09', '21:17', '21:11', '21:14']) await pick(time)
  await use('.chain-check')
  requireThat(await q('.chain-result').isHidden() && /K/.test(await q('.chain-note').innerText())
    && await q('.chain-slots button').first().getAttribute('aria-pressed') === 'true', 'Нет объяснения слабой связи.')
  if (mobile) {
    await page.setViewportSize({ width: 568, height: 320 })
    await page.evaluate(() => document.fonts.ready)
    requireThat(await q('.chain-list button').evaluateAll(rows => rows.every(row => {
      const r = row.getBoundingClientRect()
      return row.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
    })), 'При повороте телефона закрыта улика.')
  }
  await pick('21:11')
  await use('.chain-check')
  const result = await q('.chain-result').innerText()
  requireThat(await q('.chain-result').isVisible() && result.includes('R → K → M → T')
    && /ключа просмотра|viewing key/.test(result) && await saved() === before, 'Исправление не дало разбор или записало ход.')
  if (english) await verifyEnglishScreen(page, requireThat)
  await use('.chain-reset')
  requireThat(await q('.chain-check').isDisabled() && !await q('.chain-list [aria-pressed=true]').count(), 'Улики не сбросились.')
  await pick('21:14')
  await page.keyboard.press('Escape')
  requireThat(!await q('.chain').count() && await saved() === before
    && await q('[data-chain]').evaluate(button => document.activeElement === button),
  'Закрытие листа изменило журнал или не вернуло фокус к учебной цепочке.')
  await use('[data-chain]')
  if (mobile) {
    await pick('21:11')
  } else {
    for (const time of ['21:11', '21:17', '21:09', '21:14']) await pick(time)
    await q('.chain-check').press('Enter')
    requireThat(await q('.chain-result').isVisible(), 'Повторное прохождение не дало разбор.')
  }
  await use('.chain-exit')
  await q('body[data-phase=dest]').waitFor()
  const expected = JSON.parse(before)
  expected.actions.push(['continue'])
  requireThat(await saved() === JSON.stringify(expected) && !await q('.chain,[data-chain]').count(),
    'После выхода из цепочки ожидался только один обычный переход к AQYL.')
  return { language: english ? 'en' : 'ru', input: mobile ? 'touch' : 'mouse', exit: mobile ? 'skip' : 'finish' }
}

async function checkReadings(q, requireThat, same) {
  requireThat(!await q('[data-progress]').count() && await q('[data-time]').innerText() === (same ? '1' : '2'),
    'До открытия дела на сцене нужны только доступные выводы, без шкал.')
  await q('[data-case]').click()
  const scores = q('dialog[open] [data-progress]')
  requireThat(await scores.count() === 3 && await scores.locator('meter:visible').count() === 3,
    'В открытом деле нужны три видимые шкалы AQYL.')
  for (const [id, value] of [['linked', same ? 1 : 0], ['traced', 0], ['named', 0]]) {
    const score = q('dialog[open] [data-progress=' + id + ']')
    requireThat(await score.locator('meter').getAttribute('value') === String(value)
      && (value ? /\b100\s*%/ : /\b0\s*%/).test(await score.innerText()),
    'Оценка AQYL не соответствует решению о получении или подписи шкалы ' + id + '.')
  }
  await q('dialog[open] [data-close]').click()
  requireThat(!await q('[data-progress]').count(), 'После закрытия дела остались шкалы AQYL.')
}

async function verifyTurning({ page, open, read }, requireThat, receive, dest) {
  const same = receive === 'same'
  const q = selector => page.locator(selector)
  const click = selector => q(selector).click()
  const save = () => page.evaluate(key => localStorage.getItem(key), saveKey)
  const phase = name => q('body[data-phase="' + name + '"]').waitFor()
  const english = () => verifyEnglishScreen(page, requireThat)
  const menu = '[data-turning-menu]'
  const third = await read('check.html?scene=hunt:target3')
  await page.evaluate(([key, text]) => localStorage.setItem(key, text), [saveKey, checkpoint])
  await page.setViewportSize(same ? { width: 568, height: 320 } : { width: 320, height: 568 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open('index.html')
  await phase('receive')
  await click(menu)
  await click('#language-en')
  await english()
  await page.keyboard.press('Escape')
  requireThat(await q(menu).evaluate(button => document.activeElement === button), 'После смены языка потерян фокус меню.')
  await click('[data-hint]')
  await english()
  requireThat(/Damir/.test(await q('.turn-trust').innerText()), 'Нет доверия Дамира в английской подсказке.')
  await page.reload()
  await phase('receive')
  await english()
  requireThat(await save() === checkpoint && await q('[data-choice]').count() === 2
    && !await q('[data-progress],[data-time],[data-case]').count(), 'Смена языка записала ход или открыла AQYL до выбора адреса.')

  await click('[data-choice=' + receive + ']')
  await phase('hunt:target3')
  await english()
  const address = third.target.address
  requireThat(await q('[data-sealed]:visible').count() === 2 && !await q('[data-choice],[data-case],[data-progress],[data-reveal]').count()
    && await q('.known b').innerText() === address.slice(0, 6) + '…' + address.slice(-4)
    && !(await page.content()).includes(address), 'Английская сцена изменила границу видимости третьей цели.')
  await q('[data-next]').press('Enter')
  await phase('dest')
  await english()
  const before = await save()
  await click('[data-case]')
  await english()
  const file = await q('.trial-ledger').innerText()
  requireThat(file.includes('0.008 TAZ') && file.includes('Victim’s statement') && file.includes('Exchange records')
    && !await q('[data-reveal],[data-memo]').count(), 'В английских материалах AQYL изменились суммы, источники или доступ к ключу.')
  await click('[data-close]')
  await click(menu)
  await click('#language-ru')
  requireThat(await q('#turning-title').innerText() === 'Охота на тебя', 'Не восстановился русский заголовок AQYL.')
  await q('#language-en').press('Enter')
  await english()
  const accessible = await q('.turn-panel button').evaluateAll(buttons => buttons.every(button => {
    const rect = button.getBoundingClientRect()
    return button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))
  }))
  requireThat(accessible, 'На узком экране заголовок меню перекрыл действие после смены языка.')
  await click('[data-resume]')
  await page.reload()
  await phase('dest')
  await english()
  await checkReadings(q, requireThat, same)
  requireThat(await save() === before, 'Просмотр дела или перевод изменил журнал.')
  await click('[data-choice=' + dest + ']')
  await phase('dest')
  await english()
  requireThat(await save() === before && await q('[data-cancel-dest]').isVisible(),
    'Предпросмотр канала должен быть обратимым и не записывать ход.')
  await q('[data-confirm-dest]').press('Enter')
  await phase('hide')
  const moves = JSON.parse(await save()).actions.slice(3)
  const index = same ? 0 : 1
  await english()
  requireThat(await q('[data-destination=' + dest + ']').isVisible()
    && JSON.stringify(moves) === JSON.stringify([['choose', index], ['continue'], ['choose', index]]),
    'На английском экране скрытия изменился канал вывода или история ходов.')
  return { receive, dest, added: moves.length, next: 'hide' }
}

async function verifyEnglishChoices({ page, open }, requireThat, { hide, key, account, cash }) {
  const q = selector => page.locator(selector)
  const save = () => page.evaluate(name => localStorage.getItem(name), saveKey)
  const choose = id => q('[data-choice=' + id + ']').click()
  const phase = name => q('body[data-phase="' + name + '"]').waitFor()
  const first = key !== 'incoming'
  const start = JSON.parse(checkpoint)
  start.actions = [['continue'], [first ? 'pact' : 'delegate'], [first ? 'delegate' : 'pact'], ['choose', 1], ['continue'], ['choose', 0]]
  await page.setViewportSize(first ? { width: 320, height: 568 } : { width: 568, height: 320 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open('index.html')
  await q('#language-en').click()
  await page.evaluate(([name, text]) => localStorage.setItem(name, text), [saveKey, JSON.stringify(start)])

  async function inspect(name, trust, time, promise) {
    const before = await save()
    await page.reload()
    await phase(name)
    await q('.trial-ledger summary').click()
    await verifyEnglishScreen(page, requireThat)
    requireThat(await q('.aqyl [data-time]').innerText() === String(time)
      && await q('.reserve').last().locator('strong').innerText() === trust + ' / 100'
      && !await q('[data-reveal],[data-memo]').count(), 'После восстановления изменились показатели или видимость в ' + name + '.')
    if (promise) {
      const note = q('[data-promise=' + promise + ']')
      requireThat(await note.isVisible() && (await note.innerText()).includes(first ? 'Marat' : 'Timur'),
        'Потеряно дело или статус обещания в ' + name + '.')
    }
    await q('#language-ru').click()
    requireThat(await q('html').getAttribute('lang') === 'ru' && await q('.trial-ledger[open]').isVisible()
      && (await q('.trial-ledger summary').innerText()).includes('Материалы дела'), 'Перевод закрыл дело или потерял русские подписи.')
    await q('#language-en').press('Enter')
    await verifyEnglishScreen(page, requireThat)
    requireThat(await q('.trial-ledger[open]').isVisible() && await save() === before,
      'Переключение языка закрыло материалы или записало ход.')
  }

  await inspect('hide', 50, 2, null)
  const initial = await save()
  await q('#new-game').click()
  await verifyEnglishScreen(page, requireThat)
  await q('[data-cancel]').click()
  requireThat(await save() === initial && (await q('[data-destination=drop]').innerText()).includes('30%'),
    'Отмена перезапуска изменила партию или условия вывода.')
  await choose(hide)
  await phase('key')
  await inspect('key', 50, hide === 'separate' ? 1 : 2, 'pending')
  const expected = { full: 95, incoming: 60, refuse: 0 }[key]
  requireThat(await q('[data-choice]').count() === 3 && (await q('[data-choice=' + key + '] .choice-cost').innerText())
    .includes('Trust 50 → ' + expected), 'Неверная цена решения по ключу.')
  await choose(key)
  if (account) {
    await phase('account')
    await inspect('account', 95, 3, 'kept')
    requireThat((await q('[data-choice=move] .choice-cost').innerText()).includes('Trust 95 → 45'),
      'Неверная цена перехода на новый счёт.')
    await choose(account)
  }
  if (cash) {
    await phase('cash')
    await inspect('cash', account ? 45 : expected, account ? 3 : 1, key === 'refuse' ? 'broken' : 'kept')
    await choose(cash)
  }
  await phase('defense')
  const moves = JSON.parse(await save()).actions.length - start.actions.length
  await verifyEnglishScreen(page, requireThat)
  requireThat(await q('#language').isVisible() && await q('h1:visible').innerText() === 'Defense'
    && await q('[data-promise=' + (key === 'refuse' ? 'broken' : 'kept') + ']').isVisible()
    && await q('[data-dispute]').count() > 0 && moves === [hide, key, account, cash].filter(Boolean).length,
    'Защита открылась с потерянным или лишним решением либо неверным языком.')
  return { hide, key, account, cash, moves, next: 'defense' }
}

async function verifyTrail({ page, open, read }, requireThat, route, english = false) {
  const { receive, choices, reply, ending, years, kept, narrow } = route
  const { key } = choices
  const q = selector => page.locator('#moment').locator(selector)
  const save = () => page.evaluate(name => localStorage.getItem(name), saveKey)
  const phase = async name => {
    requireThat(await page.locator('body').getAttribute('data-phase') === name, 'Ожидалась фаза ' + name + '.')
    requireThat(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Сцена шире экрана в ' + name + '.')
  }
  const choose = option => q('[data-choice="' + option + '"]').click()

  const third = await read('check.html?scene=hunt:target3')
  const full = await read('check.html?scene=defense&hide=together&key=full&account=stay&cash=later')
  const notes = full.revealed.payments.filter(p => p.memo)
  requireThat(notes.length === 2 && third.target.address, 'Не удалось получить контрольные признаки закрытых данных.')
  const publicOnly = async () => {
    const html = await page.locator('body').evaluate(body => body.outerHTML)
    requireThat(!html.includes('wallet:player') && !html.includes('Ваш счёт') && !html.includes('Your account')
      && !await q('[data-translation],[data-memo]').count() && notes.every(p => !html.includes(p.memo)),
      'В публичном кадре остались скрытый счёт или записка.')
  }
  await page.evaluate(([name, save]) => localStorage.setItem(name, save), [saveKey, checkpoint])
  if (route.reduced) await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize(narrow ? { width: 320, height: 568 } : { width: 1024, height: 768 })
  await open('index.html')
  await page.locator('body[data-phase]').waitFor()
  await phase('receive')
  if (english) {
    await page.locator('[data-turning-menu]').click()
    await page.locator('#language-en').click()
    await page.keyboard.press('Escape')
  }
  await publicOnly()
  requireThat(await save() === checkpoint && await q('[data-choice]').count() === 2
    && !await q('[data-time], [data-progress]').count(), 'Получение должно восстановиться с двумя вариантами без шкал.')
  await choose(receive)
  await phase('hunt:target3')
  await publicOnly()
  requireThat(await q('[data-sealed]:visible').count() === 2 && !await q('form, [data-choice], [data-time], [data-progress], [data-reveal]').count()
    && !await page.locator('#investigate').isVisible() && !(await page.content()).includes(third.target.address),
  'У третьей цели должны остаться две закрытые операции без полного адреса и управления охотой.')
  await q('[data-next]').press('Enter')
  for (const [name, choice] of Object.entries(choices)) {
    await phase(name)
    await publicOnly()
    requireThat(!await q('[data-reveal]').count(), 'Сравнение с ключом доступно до защиты.')
    if (name === 'dest') {
      const prior = await save()
      await checkReadings(q, requireThat, receive === 'same')
      const use = button => route.reduced ? button.dblclick() : button.click()
      await use(q('[data-choice="' + choice + '"]'))
      await phase('dest')
      requireThat(await save() === prior && await q('[data-confirm-dest]').isVisible(),
        'Выбор канала записал ход до подтверждения или пропустил предпросмотр.')
      await use(q('[data-confirm-dest]'))
      await phase('hide')
      const expected = JSON.parse(prior)
      expected.actions.push(['choose', choice === 'drop' ? 0 : 1])
      requireThat(await save() === JSON.stringify(expected) && await q('[data-destination=' + choice + ']').isVisible(),
        'Подтверждение записало другой канал или лишнее решение.')
    } else if (narrow && (name === 'hide' || name === 'key')) {
      // Две точки одного тапа без задержек драйвера. Следующая кнопка
      // принимает осознанное касание, даже если Chrome продолжает счётчик.
      await q('[data-choice="' + choice + '"]').evaluate((button, first) => {
        const tap = (target, detail, y) => target.dispatchEvent(new PointerEvent('click', {
          pointerType: 'touch', bubbles: true, detail, clientX: 195, clientY: y,
        }))
        if (first) {
          tap(button, 1, 411)
          tap(document.querySelector('[data-choice="full"]'), 2, 411)
        } else tap(button, 3, 394)
      }, name === 'hide')
    } else await choose(choice)
  }
  await phase('defense')
  const before = await save()
  await publicOnly()
  const switchBack = async () => {
    const saved = await save()
    await page.locator('#language-ru').click()
    requireThat(await q('h1').innerText() === 'Защита', 'Не удалось перейти на русский в защите.')
    await page.locator('#language-en').press('Enter')
    requireThat(await q('h1').innerText() === 'Defense' && await save() === saved,
      'Перевод защиты изменил журнал либо не обновил заголовок.')
  }
  if (english) {
    await q('.trial-ledger summary').click()
    await verifyEnglishScreen(page, requireThat)
  }
  const reveal = q('[data-reveal]')
  if (key === 'refuse') {
    requireThat(!await reveal.count(), 'При отказе в ключе осталось раскрытие.')
  } else {
    const fifth = q('[data-dispute="4"]')
    if (narrow) await fifth.click()
    const verifyPick = async opened => {
      if (!narrow) return
      requireThat(await fifth.getAttribute('aria-pressed') === 'true' && await q('[data-plead]').isEnabled(),
        'При сравнении сброшен черновик возражения №05.')
      requireThat((await fifth.innerText()).includes(english ? 'Your account' : 'Ваш счёт') === opened,
        'Улика №05 должна называть счёт только при раскрытии.')
    }
    await reveal.click()
    if (english) await switchBack()
    await verifyPick(true)
    const expected = notes.filter(p => key === 'full' || p.to === 'wallet:player').map(p => p.memo)
    const html = await page.locator('body').evaluate(body => body.outerHTML)
    const actual = await q('[data-memo]:visible').allInnerTexts()
    requireThat(actual.length === expected.length && expected.every(memo => actual.includes(memo))
      && notes.every(p => expected.includes(p.memo) || !html.includes(p.memo)) && await save() === before,
    'Сравнение изменило партию или показало неверные записки.')
    if (english) {
      const translations = await q('blockquote [data-memo][lang=ru] + [data-translation]:visible').allInnerTexts()
      requireThat(await q('.trial-ledger[open]').isVisible() && translations.length === expected.length
        && translations.every(line => /Translation · [A-Z]/.test(line)), 'Закрыто дело или пропал перевод записки.')
      await verifyEnglishScreen(page, requireThat, expected)
    }
    await reveal.click()
    await verifyPick(false)
    requireThat(await reveal.evaluate(el => el === document.activeElement), 'После скрытия потерян фокус.')
    await publicOnly()
  }
  if (route.id.startsWith('pair-')) {
    const [first, second] = await q('[data-dispute] > span:last-child').evaluateAll(items =>
      items.map(item => ({ label: item.firstChild.textContent, pair: item.querySelector('small')?.innerText })))
    requireThat(first.label && first.label === second.label && first.pair && second.pair && first.pair !== second.pair,
      'Улики с одинаковым текстом должны различаться парами узлов.')
  }
  const selected = q('[data-dispute="' + reply + '"]')
  await selected.click()
  if (english) {
    await switchBack()
    await publicOnly()
    await verifyEnglishScreen(page, requireThat)
    requireThat(await selected.getAttribute('aria-pressed') === 'true' && await q('[data-plead]').isEnabled(),
      'Смена языка сбросила выбранный ответ.')
  }
  await phase('defense')
  requireThat(await save() === before, 'Выбор возражения или просмотр записали ход без подтверждения.')
  await q('[data-plead]').click()
  const verdict = async name => {
    await phase(name)
    await publicOnly()
    if (english) {
      await verifyEnglishScreen(page, requireThat)
      requireThat(await q('h1').innerText() === 'Verdict' && await q('[data-ending]').count() === Number(name === 'end'),
        'Английский приговор не показан или финал открыт раньше срока.')
      if (name === 'end' && receive === 'same' && key === 'incoming') {
        requireThat((await q('.trial-paper').innerText()).includes('without an objection would have been 8 years'),
          'В разборе должна быть база без возражения для обоих приговоров, 4 и 8 лет.')
      }
    }
    requireThat(Number.parseInt(await q('[data-years]').innerText(), 10) === years
      && Math.round(Number.parseFloat((await q('[data-kept]').innerText()).replace(',', '.')) * 1e8) === kept
      && await q('[data-years]').isVisible() && await q('[data-kept]').isVisible(),
    'Приговор или остаток не совпал с ожидаемым в ' + name + '.')
  }
  await page.locator('dialog.casefall').waitFor({ state: 'detached', timeout: 15000 })
  await verdict('court')
  await q('[data-next]').click()
  await verdict('end')
  const final = await save()
  await page.reload()
  await page.locator('body[data-phase]').waitFor()
  await verdict('end')
  requireThat(await q('[data-ending]').getAttribute('data-ending') === ending && await save() === final,
    'После восстановления изменился финал или журнал.')
  return { ending, years, kept, restored: true }
}
