const saveKey = 'zcash-game-save-v2'

// Журналы 638a650. Два верных письма, same, exchange, together, ключ, при полном stay, затем now.
function defense(key) {
  const decisions = { refuse: [2, 0], incoming: [1, 0], full: [0, 0, 0] }
  return {
    version: 2, dataset: '6c420ef72c824df5c1f3348a26f4b154e0f2f146414edc38f5d170e9c5dcacce',
    actions: [['continue'], ['attack', 1, 1, 1], ['attack', 0, 1, 1], ['choose', 0], ['continue'],
      ['choose', 1], ['choose', 1], ...decisions[key].map(index => ['choose', index])],
  }
}

export function hearingChecks(requireThat, verifyEnglishScreen) {
  return [
    ['silence', 'refuse', 'silent', 9, 0, 'keyboard'],
    ['testimony', 'refuse', 4, 8, 0, 'touch'],
    ['amount', 'refuse', 0, 5, 1_960_000, 'mouse'],
    ['exchange', 'refuse', 1, 9, 0, 'keyboard'],
    ['incoming', 'incoming', 0, 4, 1_960_000, 'touch'],
    ['full', 'full', 0, 10, 0, 'keyboard'],
  ].map(([id, key, answer, years, kept, input]) => {
    const route = { key, answer, years, kept, input }
    return ['V10-' + id, ['v2', 'defense', key, input, 'Допрос', 'Документ', 'RU → EN', answer, 'court', 'Перезагрузка'],
      context => hearing(context, requireThat, verifyEnglishScreen, route), { mobile: input === 'touch' }]
  })
}

async function hearing({ page, open, read }, requireThat, verifyEnglishScreen, { key, answer, years, kept, input }) {
  const q = selector => page.locator(selector)
  const use = selector => {
    const button = q(selector)
    if (input === 'keyboard') return button.press('Enter')
    return input === 'touch' ? button.tap() : button.click()
  }
  const saved = () => page.evaluate(name => localStorage.getItem(name), saveKey)
  const writes = () => page.evaluate(() => window.hearingWrites)
  const phase = async name => {
    await q('body[data-phase=' + name + ']').waitFor()
    requireThat(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'Горизонтальная прокрутка во время допроса или приговора.')
  }
  const position = async index => {
    const chosen = q('[data-dispute][aria-pressed=true]')
    requireThat(await chosen.count() === 1 && await chosen.getAttribute('data-dispute') === String(index)
      && await q('[data-plead]').isEnabled() && await q('[data-position]').isVisible()
      && (await q('[data-position]').innerText()).trim(), 'Позиция защиты потеряна или выбрана другая улика.')
  }
  const sample = await read('check.html?scene=defense&receive=same&dest=exchange&hide=together&key=full&account=stay&cash=now')
  const notes = sample.revealed.payments.filter(p => p.memo)
  requireThat(notes.length === 2, 'Нет контрольных записок для проверки допроса.')
  const publicOnly = async () => {
    const html = await q('body').evaluate(body => body.outerHTML)
    requireThat(!/wallet:player|Ваш счёт|Your account/.test(html) && !await q('[data-translation],[data-memo]').count()
      && notes.every(p => !html.includes(p.memo)), 'В допросе остались скрытые подписи счёта или записки.')
  }
  const start = defense(key)
  const before = JSON.stringify(start)
  await page.evaluate(([name, text]) => localStorage.setItem(name, text), [saveKey, before])
  await page.addInitScript(name => {
    window.hearingWrites = 0
    const write = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (this === localStorage && key === name) window.hearingWrites++
      return write.call(this, key, value)
    }
  }, saveKey)
  const mobile = input === 'touch'
  await page.setViewportSize(mobile ? { width: 320, height: 568 } : { width: 1440, height: 900 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open('index.html')
  await phase('defense')
  await publicOnly()
  const plead = q('[data-plead]')
  requireThat(await plead.isDisabled() && await q('[data-ask=witness]').isVisible() && await q('[data-ask=trail]').isVisible(),
    'Защита должна начинаться с двух вопросов без выбранного ответа.')

  if (input === 'mouse') {
    await page.setViewportSize({ width: 768, height: 1024 })
    await page.evaluate(() => document.fonts.ready)
    const ask = q('[data-ask=trail]')
    await ask.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    const box = await ask.boundingBox()
    requireThat(box, 'Нет кнопки для вопроса о деньгах.')
    await page.mouse.dblclick(Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2), { delay: 18 })
    requireThat(await q('[data-press]').isVisible() && !await writes(), 'Второй щелчок сам задал следующий вопрос.')
    await use('[data-press]')
    for (const target of ['#sound-settings', '#language-en']) {
      await overlap(page, q('[data-show="0"]'), q(target), requireThat)
      requireThat(!await q('dialog[open]').count() && await q('html').getAttribute('lang') === 'ru'
        && await q('[data-place]').isVisible() && !await writes(), 'Второй щелчок по документу сработал в верхней панели.')
    }
    await use('[data-back]')
    await page.setViewportSize({ width: 1440, height: 900 })
  }
  if (key === 'refuse') {
    requireThat(!await q('[data-reveal]').count(), 'При отказе в ключе доступно раскрытие.')
    await use('[data-ask=witness]')
    const initial = (await q('[data-reply]').innerText()).trim()
    await use('[data-press]')
    const followup = (await q('[data-reply]').innerText()).trim()
    requireThat(initial && followup && followup !== initial, 'Уточнение не изменило ответ свидетеля.')
    await use('[data-show="0"]')
    requireThat(!await q('[data-place]:enabled:visible').count() && await plead.isDisabled(),
      'Сходство сумм нельзя принять за опровержение показаний Дамира.')
    if (answer === 'silent') {
      await use('[data-dispute=silent]')
    } else {
      await use('[data-show="4"]')
      await use('[data-place]')
      await position(4)
      if (answer !== 4) await use('[data-back]')
    }
  }

  if (answer === 0 || answer === 1) {
    await use('[data-ask=trail]')
    if (key !== 'refuse') {
      // Здесь шестой пункт связан со счётом. Его второй конец отсутствует в публичной проекции.
      await use('[data-show="5"]')
      await use('[data-dispute="5"]')
      await publicOnly()
      await use('[data-reveal]')
      await position(5)
      const html = await q('body').evaluate(body => body.outerHTML)
      requireThat((await q('[data-dispute="5"]').innerText()).includes('Ваш счёт')
        && notes.every(p => html.includes(p.memo) === (key === 'full' || p.to === 'wallet:player')),
      'При сравнении неверно показана связь со счётом или записки ключа.')
      await use('[data-reveal]')
      await position(5)
      requireThat(await q('[data-reveal]').evaluate(button => button === document.activeElement),
        'После скрытия данных ключа фокус ушёл с кнопки сравнения.')
      await publicOnly()
    }
    await use('[data-show="0"]')
    await use('[data-press]')
    await use('[data-place]')
    await position(0)
    if (answer === 1) await use('[data-dispute="1"]')
  }

  await position(answer)
  if (mobile) await page.setViewportSize({ width: 568, height: 320 })
  await use('#language-en')
  await phase('defense')
  await verifyEnglishScreen(page, requireThat)
  await position(answer)
  const expected = answer === 'silent' ? 'I have no objection.' : await q('[data-dispute][aria-pressed=true] > span:last-child')
    .evaluate(item => item.firstChild.textContent)
  requireThat((await q('[data-position]').innerText()).toLowerCase().includes(expected.toLowerCase()),
    'Лист защиты показывает другой тезис после смены языка.')
  if (key === 'refuse' && (answer === 0 || answer === 1)) {
    for (const line of ['witness', 'trail']) {
      requireThat(await q('[data-testimony=' + line + '] p').count() === 4,
        'Протокол потерял вопрос или уточнение после смены темы.')
    }
  }
  await use('[data-charge=group] summary')
  requireThat(await q('[data-charge=group] p').first().isVisible(), 'У сговора нет пояснения.')
  await publicOnly()
  requireThat(await writes() === 0 && await saved() === before, 'До подтверждения допрос записал ход.')
  if (mobile) await doubleTap(page, plead, requireThat)
  else if (input === 'mouse') {
    await plead.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    const box = await plead.boundingBox()
    requireThat(box, 'Нет кнопки подтверждения позиции.')
    await page.mouse.dblclick(Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2), { delay: 18 })
    requireThat(await q('.trial h1').evaluate(heading => document.activeElement === heading)
      && !await q('.trial details[open]').count(), 'Повтор щелчка открыл лишний раздел или увёл фокус с приговора.')
  } else await use('[data-plead]')

  start.actions.push(['dispute', answer === 'silent' ? 0 : answer + 1])
  for (const expectedWrites of [1, 0]) {
    if (!expectedWrites) await page.reload()
    await phase('court')
    requireThat(!await q('#feedback').isVisible(), 'После подтверждения отклонена лишняя команда суда.')
    await publicOnly()
    const ruling = q('.hearing-ruling')
    if (answer === 'silent') requireThat(!await ruling.count(), 'Суд приписал молчанию возражение.')
    else {
      const decision = await ruling.innerText()
      requireThat(decision.includes(expected), 'Суд рассмотрел другую улику.')
      const lost = years === 8 ? 'Conspiracy' : years < 8 ? 'Money laundering' : null
      if (lost) requireThat(decision.includes(lost), 'Названо неверное снятое обвинение.')
    }
    requireThat(await writes() === expectedWrites && await saved() === JSON.stringify(start),
      'Подтверждение или восстановление записало лишний ход либо неверный индекс возражения.')
    requireThat(!await q('[data-plead],[data-ask],[data-place]').count() && await q('[data-years]').isVisible()
      && Number.parseInt(await q('[data-years]').innerText(), 10) === years
      && Math.round(Number.parseFloat(await q('[data-kept]').innerText()) * 1e8) === kept,
    'Суд после допроса показал неверный срок, остаток или повторный ответ.')
  }
  return { key, answer, input, years, kept, restored: true }
}

// Position the visible exhibit over the future location of the chapter bar.
async function overlap(page, exhibit, header, requireThat) {
  const target = await header.boundingBox()
  const button = await exhibit.boundingBox()
  requireThat(target && button, 'Улика или верхняя панель скрыта.')
  const left = Math.max(target.x, button.x)
  const right = Math.min(target.x + target.width, button.x + button.width)
  const x = Math.round((left + right) / 2)
  const y = Math.round(target.y + target.height / 2)
  requireThat(right > left && y > 0, 'Не удалось воспроизвести пересечение с верхней панелью.')
  const ready = await exhibit.evaluate((el, point) => {
    const rect = el.getBoundingClientRect()
    window.scrollBy(0, rect.top + rect.height / 2 - point.y)
    return el.contains(document.elementFromPoint(point.x, point.y))
  }, { x, y })
  requireThat(ready, 'Исходный щелчок должен попадать в документ.')
  await page.mouse.dblclick(x, y, { delay: 18 })
}

async function doubleTap(page, button, requireThat) {
  await button.scrollIntoViewIfNeeded()
  const box = await button.boundingBox()
  requireThat(box, 'Подтверждение скрыто после поворота телефона.')
  const x = Math.round(box.x + box.width / 2)
  const y = Math.round(box.y + box.height / 2)
  const taps = await page.evaluateHandle(() => {
    const times = []
    window.addEventListener('click', event => {
      if (event.isTrusted && event.pointerType === 'touch') times.push(event.timeStamp)
    }, true)
    return times
  })
  await page.touchscreen.tap(x, y)
  await page.touchscreen.tap(x, y)
  const [first, second] = await taps.jsonValue()
  requireThat(second - first < 350, 'Браузер не воспроизвёл два быстрых касания подтверждения.')
}
