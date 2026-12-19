const saveKey = 'zcash-game-save-v2'

// Финал 24d14c8. Два верных письма, same/exchange/together/incoming/now и молчание.
const original = JSON.stringify({
  version: 2, dataset: '6c420ef72c824df5c1f3348a26f4b154e0f2f146414edc38f5d170e9c5dcacce',
  actions: [['continue'], ['attack', 1, 1, 1], ['attack', 0, 1, 1], ['choose', 0], ['continue'],
    ['choose', 1], ['choose', 1], ['choose', 1], ['choose', 0], ['dispute', 0], ['continue']],
})

export function replayChecks(requireThat, verifyEnglishScreen) {
  return [
    ['defense', 'touch', 390, 844, ['defense', 'Возражение', 'RU → EN', '8 → 4', 'Возврат']],
    ['key', 'mouse', 1440, 900, ['key', 'Отказ', 'Молчание', '8 → 9', 'EN', 'Возврат']],
    ['exit', 'keyboard', 320, 568, ['key', 'Полный ключ', 'Раскрытие', 'Выход из защиты', 'Обновление в копии']],
  ].map(([id, input, width, height, actions]) => [
    'V13-replay-' + id, ['v2', 'end', input, ...actions],
    context => play(context, requireThat, verifyEnglishScreen, { id, input, width, height }),
    { mobile: input === 'touch' },
  ])
}

async function play({ page, read, open }, requireThat, english, { id, input, width, height }) {
  const q = selector => page.locator(selector)
  const sample = await read('check.html?scene=defense&receive=same&dest=exchange&hide=together&key=full&account=stay&cash=now')
  const notes = sample.revealed.payments.filter(p => p.memo)
  const incoming = notes.filter(p => p.to === 'wallet:player')
  requireThat(notes.length === 2 && incoming.length === 1, 'Не удалось различить полный и входящий ключи.')
  await page.evaluate(([key, save]) => localStorage.setItem(key, save), [saveKey, original])
  await page.addInitScript(key => {
    window.saveChanges = 0
    window.replayClicks = 0
    window.addEventListener('click', event => { if (event.isTrusted) window.replayClicks++ }, true)
    for (const method of ['setItem', 'removeItem', 'clear']) {
      const apply = Storage.prototype[method]
      Storage.prototype[method] = function (...args) {
        if (this === localStorage && (method === 'clear' || args[0] === key)) window.saveChanges++
        return apply.apply(this, args)
      }
    }
  }, saveKey)
  await page.setViewportSize({ width, height })
  await page.emulateMedia({ reducedMotion: 'reduce' })

  async function unchanged(step) {
    const [save, changes] = await page.evaluate(key => [localStorage.getItem(key), window.saveChanges], saveKey)
    requireThat(save === original && changes === 0, 'При переигровке была попытка изменить сохранение v2 на шаге ' + step + '.')
  }
  let lastTap
  async function use(selector, twice = false) {
    const button = q(selector)
    await button.waitFor()
    if (input === 'touch' && lastTap !== undefined) await page.waitForFunction(at => performance.now() - at >= 350, lastTap)
    if (twice) {
      await button.scrollIntoViewIfNeeded()
      const box = await button.boundingBox()
      const x = box.x + box.width / 2
      const y = box.y + box.height / 2
      const before = await page.evaluate(() => window.replayClicks)
      if (input === 'touch') {
        await page.touchscreen.tap(x, y)
        await page.touchscreen.tap(x, y)
      } else await page.mouse.dblclick(x, y, { delay: 18 })
      requireThat(await page.evaluate(() => window.replayClicks) === before + 2, 'Двойное нажатие не воспроизведено.')
    } else if (input === 'touch') await button.tap()
    else if (input === 'keyboard') await button.press('Enter')
    else await button.click()
    if (input === 'touch') lastTap = await page.evaluate(() => performance.now())
    await unchanged(selector)
  }
  async function disclosure(expected) {
    const html = await q('body').evaluate(body => body.outerHTML)
    const shown = await q('[data-memo]:visible').allInnerTexts()
    requireThat(shown.length === expected.length && expected.every(p => shown.includes(p.memo))
      && notes.every(p => expected.includes(p) || !html.includes(p.memo)), 'Раскрытие не соответствует ключу текущей партии.')
  }
  async function scene(name, copy = true) {
    await q('body[data-phase=' + name + ']').waitFor()
    await unchanged(name)
    await disclosure([])
    requireThat(await q('[data-return-original]').isVisible() === copy
      && await q('[data-comparison]').isVisible() === (copy && name === 'end')
      && !await q('dialog[open], [data-replay]:visible, #feedback:visible').count()
      && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    'Неверное состояние переигровки, непрошеное действие или горизонтальная прокрутка в ' + name + '.')
  }
  async function restored() {
    await scene('end', false)
    requireThat(await q('[data-play-again]').isVisible() && await q('[data-ending=needless]').isVisible()
      && await q('[data-years="8"]').isVisible() && await q('[data-kept="0"]').isVisible()
      && await q('[data-reveal=off]').isVisible(), 'Не восстановлен исходный финал с входящим ключом.')
  }
  async function start(point) {
    await use('[data-play-again]')
    requireThat(await q('[data-replay]:visible').count() === 2, 'Не предложены обе точки переигровки.')
    await use('[data-replay=' + point + ']', input !== 'keyboard')
    await scene(point)
    requireThat(!await q('[data-play-again]:visible, [data-ending], [data-press], details[open]').count(),
      'В копию перенесён финал или повторное нажатие сработало на новом экране.')
  }
  await open('index.html')
  await restored()
  if (id === 'exit') {
    await use('#new-game')
    const staleReset = await q('[data-restart]').elementHandle()
    await use('[data-cancel]')
    await use('[data-reveal]')
    await disclosure(incoming)
    await start('key')
    await use('[data-choice=full]')
    await scene('account')
    await use('[data-choice=stay]')
    await scene('cash')
    await use('[data-choice=now]')
    await scene('defense')
    await use('[data-reveal]')
    await disclosure(notes)
    await use('[data-return-original]')
    requireThat(await q('body[data-phase=defense]').count() && await q('[data-confirm-return]').isVisible(),
      'Копия закрыта без подтверждения.')
    await use('[data-confirm-return]')
    await staleReset.evaluate(button => button.click())
    await unchanged('отменённый перезапуск после выхода из повтора')
    await restored()
    await use('#new-game')
    await staleReset.evaluate(button => button.click())
    await staleReset.dispose()
    await unchanged('старое подтверждение при новом запросе')
    await use('[data-cancel]')
    await use('[data-reveal]')
    await disclosure(incoming)
    await start('key')
    await use('[data-choice=refuse]')
    await scene('cash')
    await page.reload()
    await restored()
    return { input, exit: 'defense', reload: 'cash', writes: 0 }
  }

  await start(id)
  if (id === 'key') {
    await use('[data-choice=refuse]')
    await scene('cash')
    await use('[data-choice=now]')
    await scene('defense')
  }
  requireThat(await q('[data-plead]').isDisabled() && !await q('[data-dispute][aria-pressed=true]').count()
    && await q('[data-reveal]').count() === Number(id === 'defense'), 'Защита унаследовала прежний ответ или неверный ключ.')
  if (id === 'defense') {
    await use('[data-reveal]')
    await disclosure(incoming)
    await use('[data-reveal]')
    await disclosure([])
    await use('[data-dispute="0"]')
    await use('#language-en')
    await english(page, requireThat)
  } else await use('[data-dispute=silent]')
  await use('[data-plead]', true)
  await scene('court')
  const years = id === 'defense' ? 4 : 9
  requireThat(Number.parseInt(await q('[data-years]').innerText(), 10) === years
    && !await q('details[open]').count(), 'В копии неверный срок либо повторное нажатие раскрыло материалы.')
  await use('[data-next]')
  await scene('end')
  if (id === 'key') await use('#language-en')
  await english(page, requireThat)
  for (const [attribute, expected] of [['data-original-years', 8], ['data-replay-years', years]]) {
    const line = q('[' + attribute + ']')
    requireThat(await line.isVisible() && await line.getAttribute(attribute) === String(expected)
      && (await line.innerText()).match(/[0-9]+/g)?.includes(String(expected)), 'В сравнении перепутаны сроки двух партий.')
  }
  await use('[data-return-original]', true)
  await restored()
  requireThat(await q('[data-play-again]:focus').count(), 'Повторный ввод на возврате ушёл на перезапуск.')
  await english(page, requireThat)
  await page.reload()
  await restored()
  return { input, original: 8, years, writes: 0, restored: true }
}
