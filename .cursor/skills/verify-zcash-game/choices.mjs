const saveKey = 'zcash-game-save-v2'

export function choiceChecks(requireThat) {
  const trial = ['Приём средств', 'Скрыть текст', 'Цель 3', 'AQYL', 'Дело', 'Защита', 'Молчание', 'Разбор']
  return [
    ['V9-pattern', ['Чистый старт', 'Марат', 'Образец', 'Тимур', 'Две связи', 'Образец', ...trial],
      context => play(context, requireThat, false)],
    ['V9-delegate', ['Чистый старт', 'Отмена поручения', 'Передать оба дела', 'Восстановление', ...trial],
      context => play(context, requireThat, true)],
  ]
}

async function play({ page, open, read }, requireThat, delegated) {
  const q = selector => page.locator(selector)
  const click = selector => q(selector).click()
  const scene = selector => q('#moment').locator(selector)
  const save = () => page.evaluate(key => localStorage.getItem(key), saveKey)
  const phase = async name => {
    requireThat(await q('body').getAttribute('data-phase') === name, 'V9 ожидал фазу ' + name + '.')
    requireThat(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'Появилась горизонтальная прокрутка в ' + name + '.')
  }
  const reload = async name => {
    const prior = await save()
    await page.reload()
    await q('body[data-phase]').waitFor()
    await phase(name)
    requireThat(await save() === prior, 'Загрузка партии изменила журнал.')
  }

  await page.setViewportSize(delegated ? { width: 390, height: 844 } : { width: 1440, height: 900 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open('index.html')
  await q('#continue').waitFor()
  requireThat(await save() === null, 'V9 должен начинаться без сохранения.')
  await click('#continue')

  async function guidedStep(action) {
    const prior = await save()
    await click('#investigate')
    await click('dialog[open] [data-guide]')
    const lead = q('dialog[open] [data-lead]')
    requireThat(await lead.isVisible() && (await lead.innerText()).trim(), 'По текущим уликам нет видимого следующего действия.')
    await lead.press('Enter')
    const confirm = q('dialog[open] [data-' + action + ']')
    requireThat(await confirm.isVisible() && await save() === prior,
      'Подсказка должна привести к шагу ' + action + ' без автоматического хода.')
    await confirm.click()
    if (action === 'confirm') await click('dialog[open] [data-return]')
  }

  async function handoff() {
    const prior = await save()
    await click('#investigate')
    await click('dialog[open] [data-delegate]')
    requireThat(/показани/i.test(await q('dialog[open]').innerText()), 'Цена передачи дела должна быть видна до подтверждения.')
    await click('dialog[open] #back')
    await click('dialog[open] [data-delegate]')
    requireThat(await save() === prior, 'Открытие или отмена поручения изменили ход.')
    await click('dialog[open] [data-handoff]')
    requireThat(await q('#feedback').isVisible() && /Дамир/.test(await q('#feedback').innerText()), 'Не видно, кому передано дело.')
  }

  await phase('hunt:target1')
  if (delegated) await handoff()
  else await guidedStep('pattern')
  await reload('hunt:target2')
  if (delegated) await handoff()
  else for (const step of ['confirm', 'open', 'confirm', 'pattern']) await guidedStep(step)
  await reload('receive')
  const moves = JSON.parse(await save()).actions.map(([type]) => type)
  const expected = delegated ? 'continue,delegate,delegate' : 'continue,pattern,link,open,link,pattern'
  requireThat(moves.join() === expected, 'Маршрут охоты зациклился, пропустил необходимый шаг или отправил лишнее письмо.')

  const writes = await page.evaluateHandle(key => {
    let count = 0
    const write = Storage.prototype.setItem
    Storage.prototype.setItem = function (name, value) {
      if (this === localStorage && name === key) count++
      return write.call(this, name, value)
    }
    return () => count
  }, saveKey)

  const panels = []
  async function capturePanel() {
    panels.push(await scene('dialog[open]').evaluate(panel => panel.outerHTML))
  }

  async function inspect(name, expectedWrites) {
    await phase(name)
    const prior = await save()
    await scene('[data-hint]').click()
    await capturePanel()
    requireThat(await scene('dialog[open] .turn-help .turn-trust').isVisible(), 'В подсказке ' + name + ' нет доверия Дамира.')
    await page.keyboard.press('Escape')
    if (name === 'receive') {
      await scene('[data-turning-menu]').click()
      await capturePanel()
      requireThat(await scene('[data-motion]').isDisabled(), 'Меню разрешает движение вопреки настройкам системы.')
      await scene('[data-art]').click()
      requireThat(await scene('[data-restore]').isVisible() && !await scene('[data-choice=same]').isVisible(),
        'Меню не скрыло выбор адреса или пропала кнопка возврата.')
      await page.keyboard.press('Escape')
      requireThat(await scene('[data-choice]:visible').count() === 2, 'После возврата должны быть доступны оба адреса.')
    }
    if (name === 'dest') {
      await scene('[data-case]').click()
      await capturePanel()
      requireThat(await scene('dialog[open] .trial-ledger[open] p').count() > 0,
        'В материалах AQYL нет журнала открытых операций.')
      await scene('dialog[open] [data-close]').click()
      requireThat(await scene('[data-progress]:visible').count() === 3 && await scene('[data-time]').innerText() === '2',
        'На мониторах AQYL должны быть три шкалы и два доступных вывода.')
    } else {
      requireThat(!await scene('[data-progress],[data-time],[data-case]').count(), 'Следствие открылось раньше второй главы.')
    }
    await phase(name)
    requireThat(await writes.evaluate(count => count()) === expectedWrites
      && await save() === prior && !await scene('[data-reveal],[data-memo]').count(),
      'Просмотр материалов записал ход или раскрыл закрытые данные в ' + name + '.')
  }

  await inspect('receive', 0)
  await scene('[data-choice=fresh]').click()
  await inspect('hunt:target3', 1)
  requireThat(await scene('[data-sealed]:visible').count() === 2, 'У третьей цели нужны две закрытые операции.')
  await scene('[data-next]').click()
  await inspect('dest', 2)
  await writes.dispose()
  for (const choice of ['drop', 'separate', 'refuse', 'later']) await scene('[data-choice=' + choice + ']').click()
  await reload('defense')
  const evidence = await scene('[data-dispute]').allInnerTexts()
  for (const label of ['Переписка с первой жертвой', 'Переписка со второй жертвой']) {
    requireThat(evidence.some(text => text.includes(label)) === !delegated,
      'Состав переписки в суде должен соответствовать фактическим письмам игрока.')
  }
  requireThat(evidence.some(text => text.includes('Показания сообщника')) && !await scene('[data-reveal]').count(),
    'При отказе Дамир даёт показания без раскрытия по ключу.')
  requireThat((await scene('[data-delegated]:visible').count() > 0) === delegated,
    'В защите потерялось последствие передачи дела или появилась чужая ветка.')
  await scene('[data-dispute=silent]').click()
  await scene('[data-plead]').click()
  await phase('court')
  await scene('[data-next]').click()
  await reload('end')
  requireThat((await scene('[data-delegated]:visible').count() > 0) === delegated && await scene('[data-ending]').isVisible(),
    'В разборе не совпадает способ прохождения охоты.')
  const full = await read('check.html?scene=defense&hide=together&key=full&account=stay&cash=later')
  const notes = full.revealed.payments.flatMap(payment => payment.memo ? [payment.memo] : [])
  const closed = ['wallet:player', 'Ваш счёт', 'data-reveal', 'data-memo', ...notes]
  requireThat(notes.length === 2 && panels.every(html => closed.every(token => !html.includes(token))),
    'Подсказка, меню или материалы AQYL преждевременно раскрыли сведения из ключа.')
  return { openingMoves: moves.length, delegated, restored: ['hunt:target2', 'receive', 'defense', 'end'] }
}
