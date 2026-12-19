const saveKey = 'zcash-game-save-v2'

export function twoHuntChecks(requireThat, verifyEnglishScreen) {
  return [
    ['ru', 'touch', 390, 844, 'A4'],
    ['en', 'keyboard', 1280, 800, 'A2'],
    ['ru', 'mouse', 768, 1024, 'A4'],
  ].map(([language, input, width, height, first]) => [
    'V12-hunts-' + first + '-' + input,
    [language, input, 'Марат', 'Замена квитанции', 'Образец', 'Тимур', first, 'Две связи', 'Образец', 'Получение'],
    context => play(context, requireThat, verifyEnglishScreen, { language, input, width, height, first }),
    { mobile: input === 'touch' },
  ])
}

async function play({ page, open }, requireThat, english, { language, input, width, height, first }) {
  const q = selector => page.locator(selector)
  const expected = []
  await page.setViewportSize({ width, height })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(key => {
    const set = Storage.prototype.setItem
    window.huntWrites = 0
    window.huntClicks = 0
    window.addEventListener('click', e => { if (e.isTrusted) window.huntClicks++ }, true)
    Storage.prototype.setItem = function (name, value) {
      if (this === localStorage && name === key) window.huntWrites++
      return set.call(this, name, value)
    }
  }, saveKey)
  await open('index.html')
  await q('#continue').waitFor()
  let lastTap = -Infinity
  async function use(selector, move) {
    const button = q(selector)
    await button.waitFor()
    if (input === 'touch') await page.waitForFunction(at => performance.now() - at >= 350, lastTap)
    const boundary = selector === '#investigate' || selector === 'dialog[data-mode=pattern] #back'
    if (boundary && input !== 'keyboard') {
      // Второе нажатие попадает в уже перерисованный лист в той же точке.
      await button.scrollIntoViewIfNeeded()
      const box = await button.boundingBox()
      const x = box.x + box.width / 2
      const y = box.y + box.height / 2
      const before = await page.evaluate(() => window.huntClicks)
      if (input === 'touch') {
        await page.touchscreen.tap(x, y)
        await page.touchscreen.tap(x, y)
      } else await page.mouse.dblclick(x, y, { delay: 18 })
      requireThat(await page.evaluate(() => window.huntClicks) === before + 2, 'Не получены два нажатия на ' + selector)
    } else if (input === 'mouse') await button.click()
    else if (input === 'touch') await button.tap()
    else await button.press('Enter')
    if (input === 'touch') lastTap = await page.evaluate(() => performance.now())
    if (move) expected.push(move)
    const [save, writes] = await page.evaluate(key => [JSON.parse(localStorage.getItem(key)), window.huntWrites], saveKey)
    requireThat(writes === expected.length && (expected.length === 0 ? save === null
      : save?.version === 2 && JSON.stringify(save.actions) === JSON.stringify(expected)),
    'Неверная история или лишняя запись после ' + selector + ' на пути через ' + first + '.')
  }
  async function desk(mode) {
    await use('#investigate')
    const sheet = q('dialog[open][data-mode=' + mode + ']')
    requireThat(await sheet.isVisible(), 'Ожидалось расследование ' + mode + '.')
    requireThat(!await sheet.locator('[aria-pressed=true]').count(), 'Повторное нажатие на вход выбрало улику или адрес.')
    if (language === 'en') await english(page, requireThat)
    await use('[data-journal]')
    await use('dialog[open][data-mode=journal] [data-desk]')
    requireThat(await sheet.isVisible(), 'Из журнала нельзя вернуться к ' + mode + '.')
  }
  async function send(recipient, phase) {
    await use('[data-review]')
    requireThat((await q('dialog[open] .field strong').allInnerTexts()).includes(recipient),
      'В предпросмотре образца ожидался получатель ' + recipient + '.')
    if (language === 'en') await english(page, requireThat)
    await use('[data-pattern]', ['pattern'])
    await q('body[data-phase="' + phase + '"]').waitFor()
  }
  async function fit(state) {
    requireThat(await q('[data-fit=' + state + ']').isVisible()
      && await q('[data-review]:visible:enabled').count() === Number(state === 'solved'),
    'У Марата неверная сверка или доступность письма в состоянии ' + state + '.')
  }
  if (language === 'en') await use('#language-en')
  await use('#continue', ['continue'])
  await desk('receipts')
  await fit('empty')
  await use('[data-slip=T1]')
  await use('[data-clear-slips]')
  await fit('empty')
  for (const [id, state] of [['T3', 'single'], ['T1', 'mismatch'], ['T2', 'pair'], ['T3', 'miss'], ['T4', 'solved']]) {
    await use('[data-slip=' + id + ']')
    await fit(state)
    if (language === 'en') await english(page, requireThat)
  }
  const selected = await q('[data-slip][aria-pressed=true]').evaluateAll(buttons => buttons.map(b => b.dataset.slip).sort())
  requireThat(selected.join() === 'T1,T2,T4', 'После замены на столе осталась неверная квитанция.')
  await use('[data-review]')
  await use('dialog[data-mode=pattern] #back')
  await fit('solved')
  await send('A2', 'hunt:target2')
  await desk('theory')
  async function verdict(address, value) {
    requireThat(await q('[data-suspect][aria-pressed=true]').getAttribute('data-suspect') === address
      && await q('[data-verdict=' + value + ']').isVisible(), 'У Тимура для ' + address + ' ожидался вывод ' + value + '.')
    requireThat(await q('[data-review]').count() === Number(value === 'supported'),
      'Письмо должно быть доступно только для подтверждённой версии.')
    if (value === 'excluded') {
      const links = await q('.trail-basis span').allTextContents()
      requireThat(links.length === 2 && links.some(s => s.includes('A1') && s.includes('A4'))
        && links.some(s => s.includes('A4') && s.includes('A2'))
        && await q('[data-suspect=A2].excluded').isVisible(), 'Потеряно одно из оснований исключения A2.')
    }
    if (value === 'supported') {
      const payments = await q('.order-proof > div').allTextContents()
      requireThat(payments.length === 3 && payments.every(s => s.includes('A3') && /0[.,]012 TAZ/.test(s))
        && new Set(payments).size === 3, 'Нужны три разных чека по 0,012 TAZ на A3.')
    }
    if (language === 'en') await english(page, requireThat)
  }
  await use('[data-suspect=A3]')
  await verdict('A3', 'hypothesis')
  await use('[data-suspect=A2]')
  await verdict('A2', 'hypothesis')
  requireThat(await q('[data-trace]').count() === 5 && !await q('[data-trace=T6],[data-trace=T7]').count(),
    'До открытия адреса у Тимура должны быть только пять исходных операций.')
  // Индексы v2 зависят от порядка раскрытия адресов, а номера операций закрепляются при первом показе.
  if (first === 'A2') {
    await use('[data-trace=T1]')
    await use('[data-unfold=A2]', ['open', 1])
    await use('[data-trace=T6]')
    await use('[data-bind=T6]', ['link', 3, 1])
    await verdict('A2', 'hypothesis')
  }
  await use('[data-trace=T5]')
  await use('[data-bind=T5]', ['link', 0, 3])
  if (first === 'A2') {
    await verdict('A2', 'excluded')
    await use('[data-suspect=A3]')
    await verdict('A3', 'hypothesis')
  } else await verdict('A2', 'hypothesis')
  requireThat(await q('[data-trace=T5][aria-pressed=true]').isVisible(), 'После проверки потерян текущий платёж T5.')
  await use('[data-unfold=A4]', ['open', 3])
  if (first === 'A4') {
    await verdict('A2', 'hypothesis')
    await use('[data-trace=T7]')
    await use('[data-bind=T7]', ['link', 1, 2])
    await verdict('A2', 'excluded')
    await use('[data-suspect=A3]')
  }
  await verdict('A3', 'supported')
  await use('[data-review]')
  await use('dialog[data-mode=pattern] #back')
  await verdict('A3', 'supported')
  const oldReview = await q('[data-review]').elementHandle()
  await use('[data-suspect=A2]')
  await oldReview.evaluate(el => el.click())
  await oldReview.dispose()
  requireThat(await q('dialog[open][data-mode=theory]').isVisible(), 'Старое нажатие открыло письмо после смены версии.')
  await verdict('A2', 'excluded')
  await use('[data-suspect=A3]')
  await verdict('A3', 'supported')
  await send('A3', 'receive')
  return { language, input, first, actions: expected.length, phase: 'receive' }
}
