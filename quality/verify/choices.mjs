import { openJournal } from './hunt.mjs'

const saveKey = 'zcash-game-save-v2'
const desktop = { width: 1440, height: 900 }
const phone = { width: 390, height: 844 }

export function choiceChecks(requireThat) {
  const trial = ['Приём средств', 'Скрыть текст', 'Цель 3', 'AQYL', 'Дело', 'Защита', 'Молчание', 'Разбор']
  const pacts = [
    { key: 'full', pledgeTarget: 1, trust: 95, weight: 60 },
    { key: 'incoming', pledgeTarget: 2, trust: 60, weight: 60 },
    { key: 'refuse', pledgeTarget: 1, trust: 0, weight: 100 },
  ]
  return [
    ['V9-pattern', ['Чистый старт', 'Марат', 'Образец', 'Тимур', 'Две связи', 'Образец', ...trial],
      context => play(context, requireThat, false)],
    ['V9-delegate', ['Чистый старт', 'Отмена поручения', 'Передать оба дела', 'Восстановление', ...trial],
      context => play(context, requireThat, true)],
    ...pacts.map(route => ['V9-pact-' + route.key,
      ['Чистый старт', 'Выйти из разговора', 'Escape', 'Дать слово на цели ' + route.pledgeTarget,
        'Обычное поручение на другой цели', 'Восстановление', route.key, 'Доверие', 'Показания', 'Приговор', 'Разбор'],
      context => pact(context, requireThat, route)]),
    ['V9-touch-journal', ['Чистый старт', 'Звонок Дамиру', 'Двойное касание', 'Тимур', 'Открытие журнала'],
      context => tablet(context, requireThat), { mobile: true }],
    ...['handoff', 'pattern'].map(action => ['V9-touch-' + action,
      ['Чистый старт', 'Марат', 'Тимур', action, 'Двойное касание', 'Приём средств', 'Выбор адреса'],
      context => touch(context, requireThat, action), { mobile: true }]),
  ]
}

async function start({ page, open }, requireThat, viewport) {
  const q = selector => page.locator(selector)
  const click = selector => q(selector).click()
  const scene = selector => q('#moment').locator(selector)
  const save = () => page.evaluate(key => localStorage.getItem(key), saveKey)
  const phase = async name => {
    requireThat(await q('body').getAttribute('data-phase') === name, 'V9 ожидал фазу ' + name + '.')
    if (['prologue', 'hunt:target1', 'hunt:target2', 'receive', 'hunt:target3', 'dest', 'hide'].includes(name)) {
      requireThat(!await q('[data-promise]').count(), 'Результат обещания появился до вопроса о ключе в ' + name + '.')
    }
    if (name !== 'hunt:target1' && name !== 'hunt:target2') {
      requireThat(!await q('#call').isVisible() && !await q('[data-negotiate],[data-pact],[data-unconditional],[data-handoff]').count(),
        'Разговор с Дамиром остался доступен вне охоты в ' + name + '.')
    }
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

  await page.setViewportSize(viewport)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open('index.html')
  await q('#continue').waitFor()
  requireThat(await save() === null, 'V9 должен начинаться без сохранения.')
  await phase('prologue')
  await click('#continue')
  return { q, click, scene, save, phase, reload }
}

function countWrites(page) {
  return page.evaluateHandle(key => {
    let count = 0
    const write = Storage.prototype.setItem
    Storage.prototype.setItem = function (name, value) {
      if (this === localStorage && name === key) count++
      return write.call(this, name, value)
    }
    return () => count
  }, saveKey)
}

async function play({ page, open, read }, requireThat, delegated) {
  const { q, click, scene, save, phase, reload } = await start({ page, open }, requireThat, delegated ? phone : desktop)

  async function guidedStep(action) {
    const prior = await save()
    if (!await q('dialog[open]').count()) await openJournal(page, requireThat, click)
    await click('dialog[open] [data-guide]')
    const lead = q('dialog[open] [data-lead]')
    requireThat(await lead.isVisible() && (await lead.innerText()).trim(), 'По текущим уликам нет видимого следующего действия.')
    await lead.press('Enter')
    const confirm = q('dialog[open] [data-' + action + ']')
    requireThat(await confirm.isVisible() && await save() === prior,
      'Подсказка должна привести к шагу ' + action + ' без автоматического хода.')
    await confirm.click()
    if (action === 'confirm') requireThat(await q('dialog[open] [data-guide]').isVisible(), 'Подтверждение не предлагает продолжения.')
    if (action === 'open') requireThat(await q('dialog[open] [data-opened=A4]').isVisible(), 'Потерян журнал после открытия адреса.')
  }

  async function handoff() {
    const prior = await save()
    await openJournal(page, requireThat, click)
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

  const writes = await countWrites(page)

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
      requireThat(!await scene('[data-progress]').count() && await scene('[data-time]').innerText() === '2',
        'После нового адреса ожидаются два доступных вывода, без шкал в сцене.')
      await scene('[data-case]').click()
      await capturePanel()
      requireThat(await scene('dialog[open] .trial-ledger[open] p').count() > 0
        && await scene('dialog[open] [data-progress] meter:visible').count() === 3,
      'В материалах AQYL нет журнала открытых операций или трёх шкал.')
      const readable = await scene('dialog[open] .trial-ledger').evaluate(list => {
        list.scrollTop = list.scrollHeight
        const close = list.closest('dialog').querySelector('[data-close]')
        const box = close.getBoundingClientRect()
        return list.scrollTop > 0 && list.getBoundingClientRect().top >= box.bottom &&
          close.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
      })
      requireThat(readable, 'После прокрутки дела содержимое перекрывает заголовок или закрытие.')
      await scene('dialog[open] [data-close]').click()
      requireThat(!await scene('[data-progress]').count() && await scene('[data-time]').innerText() === '2',
        'После закрытия дела осталось содержимое шкал или изменился запас выводов.')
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
  const beforeChannel = await save()
  await scene('[data-choice=exchange]').click()
  await scene('[data-cancel-dest]').click()
  await phase('dest')
  await scene('[data-choice=drop]').click()
  await phase('dest')
  requireThat(await save() === beforeChannel && await writes.evaluate(count => count()) === 2,
    'Просмотр или отмена канала вывода записали ход.')
  await scene('[data-confirm-dest]').click()
  await phase('hide')
  requireThat(await writes.evaluate(count => count()) === 3, 'После подтверждения канала ожидалась ровно одна запись.')
  await writes.dispose()
  await reload('hide')
  requireThat((await scene('[data-destination=drop]').innerText()).includes('30'), 'После восстановления забыта цена канала вывода.')
  for (const choice of ['separate', 'refuse', 'later']) await scene('[data-choice=' + choice + ']').click()
  await reload('defense')
  requireThat(!await q('[data-promise]').count(), 'Игра приписала обещание без переговоров.')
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

async function pact({ page, open }, requireThat, route) {
  const { key, pledgeTarget, trust, weight } = route
  const { q, click, scene, save, phase, reload } = await start({ page, open }, requireThat, key === 'full' ? desktop : phone)
  const panel = selector => q('dialog[open]').locator(selector)
  const choose = answer => scene('[data-choice=' + answer + ']').click()

  async function call(target) {
    const offer = target === pledgeTarget
    const available = target <= pledgeTarget
    const before = await save()
    const writes = await countWrites(page)
    await q('#call').press('Enter')
    requireThat(await panel('[data-unconditional]').isVisible() && !await panel('[data-pact],[data-handoff]').count(),
      'Первый экран разговора должен предлагать варианты без подтверждения хода.')
    requireThat(await panel('[data-negotiate]').count() === Number(available),
      'Дать слово можно один раз, на любой из двух целей.')
    await panel('[data-leave]').click()
    requireThat(!await q('dialog[open]').count() && await q('#investigate').isVisible(),
      'После отказа от разговора нельзя вернуться к расследованию.')

    const confirm = panel(offer ? '[data-pact]' : '[data-handoff]')
    async function preview() {
      await click('#call')
      await panel(offer ? '[data-negotiate]' : '[data-unconditional]').click()
      requireThat(await confirm.isVisible() && (offer ? /ключ/i : /показани/i).test(await q('dialog[open]').innerText()),
        'До подтверждения разговора должны быть видны условия и последствия.')
    }

    await preview()
    await page.keyboard.press('Escape')
    await q('dialog[open]').waitFor({ state: 'detached' })
    await preview()
    requireThat(await save() === before && await writes.evaluate(count => count()) === 0,
      'Просмотр, выход или Escape засчитались как договорённость.')
    await confirm.click()
    requireThat(await writes.evaluate(count => count()) === 1, 'Подтверждённое поручение должно записать ровно один ход.')
    await writes.dispose()
  }

  await phase('hunt:target1')
  await call(1)
  await reload('hunt:target2')
  await call(2)
  await reload('receive')
  const expected = pledgeTarget === 1 ? [['continue'], ['pact'], ['delegate']] : [['continue'], ['delegate'], ['pact']]
  const game = JSON.parse(await save())
  requireThat(game.version === 2 && JSON.stringify(game.actions) === JSON.stringify(expected),
    'В v2 должно сохраниться одно обещание и одно обычное поручение без писем.')

  await choose('fresh')
  await phase('hunt:target3')
  await scene('[data-next]').click()
  await phase('dest')
  const prior = await save()
  await choose('drop')
  await phase('dest')
  requireThat(await save() === prior, 'Предварительный выбор канала при обещании записал ход.')
  await scene('[data-confirm-dest]').click()
  await phase('hide')
  await choose('separate')
  const result = key === 'refuse' ? 'broken' : 'kept'
  async function promise(name, state = result) {
    await reload(name)
    requireThat(!await scene('[data-promise] img').count(), 'Восстановление повторило реакцию Дамира.')
    const marker = scene('[data-promise=' + state + ']')
    const victim = pledgeTarget === 1 ? 'Марата' : 'Тимура'
    requireThat(await scene('[data-promise]').count() === 1 && await marker.isVisible() && (await marker.innerText()).includes(victim),
      'После восстановления в ' + name + ' ожидалось состояние обещания ' + state + '.')
  }

  await promise('key', 'pending')
  requireThat(await scene('[data-choice]:visible:enabled').count() === 3,
    'Обещание не должно запрещать отказ или ограничивать выбор ключа.')
  await scene('img.damir-05').evaluate(img => img.decode())
  await choose(key)
  await scene('[data-promise=' + result + '] img.damir-' + result).evaluate(img => img.decode())
  if (key === 'full') {
    await promise('account')
    await choose('stay')
  }
  await promise('cash')
  await choose('later')
  await promise('defense')
  requireThat((await scene('.trial-main').innerText()).includes('Доверие Дамира · ' + trust + ' из 100'),
    'После ответа по ключу и восстановления неверно посчитано доверие Дамира.')
  requireThat(!await scene('[data-dispute]').filter({ hasText: 'Переписка' }).count()
    && await scene('[data-dispute]').filter({ hasText: 'Показания сообщника' }).isVisible(),
    'В суде после двух поручений должны остаться показания Дамира без переписки игрока.')
  const ledger = scene('.trial-ledger')
  await ledger.locator('summary').click()
  const testimony = ledger.locator('p').filter({ hasText: 'Показания сообщника' })
  requireThat(await testimony.isVisible() && (await testimony.innerText()).includes(weight + '%'),
    'В материалах дела вес показаний Дамира не соответствует ответу по ключу.')
  await scene('[data-dispute=silent]').click()
  await scene('[data-plead]').click()
  await promise('court')
  await scene('[data-next]').click()
  await promise('end')
  requireThat(await scene('[data-ending]').isVisible(), 'После переговоров не показан итог дела.')
  return { target: pledgeTarget, promise: result, trust, testimonyPercent: weight }
}

async function touch({ page, open }, requireThat, action) {
  const { q, phase, save } = await start({ page, open }, requireThat, { width: 320, height: 568 })
  const tap = selector => q(selector).tap()
  async function clue() {
    if (!await q('dialog[open]').count()) await openJournal(page, requireThat, tap)
    await tap('[data-guide]')
    await tap('[data-lead]')
  }
  await clue()
  await tap('[data-pattern]')
  await phase('hunt:target2')
  if (action === 'handoff') {
    await openJournal(page, requireThat, tap)
    await tap('[data-delegate]')
  } else {
    for (const step of ['confirm', 'open', 'confirm']) {
      await clue()
      await tap('[data-' + step + ']')
      if (step === 'confirm') await tap('[data-return]')
    }
    await clue()
  }

  const { before, writes, second } = await doubleTap({ page, q, save }, requireThat, action, 'same')
  await phase('receive')
  const after = JSON.parse(await save()).actions
  const move = action === 'handoff' ? 'delegate' : 'pattern'
  requireThat(await writes.evaluate(count => count()) === 1 && after.length === before + 1 && after.at(-1)[0] === move,
    'Повторное касание кнопки в журнале приняло решение на следующем экране.')
  await page.waitForFunction(at => performance.now() - at >= 350, second.time)
  await tap('[data-choice=same]')
  await phase('hunt:target3')
  requireThat(await writes.evaluate(count => count()) === 2 && JSON.parse(await save()).actions.at(-1)[0] === 'choose',
    'После двойного касания выбор адреса не принят ровно один раз.')
  return { move, repeatedOver: second.target, writes: 2 }
}

async function tablet({ page, open }, requireThat) {
  const { q, phase, save } = await start({ page, open }, requireThat, { width: 768, height: 1024 })
  await q('#call').tap()
  await q('[data-unconditional]').tap()
  const { writes, second } = await doubleTap({ page, q, save }, requireThat, 'handoff', 'investigate')
  await phase('hunt:target2')
  const after = await save()
  requireThat(!await q('dialog[open]').count() && await q('#investigate').isVisible(),
    'Второе касание открыло журнал Тимура без решения игрока.')
  requireThat(JSON.parse(after).actions.map(a => a[0]).join() === 'continue,delegate', 'Ожидалось одно поручение.')
  await page.waitForFunction(at => performance.now() - at >= 350, second.time)
  await openJournal(page, requireThat, selector => q(selector).tap())
  requireThat(await q('dialog[open][data-mode=journal]').isVisible() && await save() === after &&
    await writes.evaluate(count => count()) === 1, 'Намеренное открытие журнала не сработало или изменило партию.')
  return { move: 'delegate', repeatedOver: second.target, writes: 1 }
}

async function doubleTap({ page, q, save }, requireThat, action, expectedTarget) {
  const button = q('dialog[open] [data-' + action + ']')
  await button.scrollIntoViewIfNeeded()
  const box = await button.boundingBox()
  requireThat(box, 'Подтверждение не видно на экране.')
  const x = Math.round(box.x + box.width / 2)
  const y = Math.round(box.y + box.height / 2)
  const before = JSON.parse(await save()).actions.length
  const writes = await countWrites(page)
  const touches = await page.evaluateHandle(action => {
    const hits = []
    window.addEventListener('click', event => {
      const button = event.target.closest('button')
      if (event.pointerType === 'touch') hits.push({
        target: button?.hasAttribute('data-' + action) ? action : button?.dataset.choice ?? button?.id,
        time: event.timeStamp,
      })
    }, true)
    return hits
  }, action)
  await page.touchscreen.tap(x, y)
  await page.touchscreen.tap(x, y)
  const [first, second] = await touches.jsonValue()
  requireThat(first?.target === action && second?.target === expectedTarget && second.time - first.time < 350,
    'Не воспроизвелось перекрытие двух кнопок при быстром касании. Проверьте компоновку.')
  requireThat(await page.evaluate(() => document.activeElement?.tagName === 'H1'),
    'Повторное касание перевело фокус на кнопку следующей сцены.')
  const saved = await save()
  await page.keyboard.press('Enter')
  requireThat(await save() === saved && !await q('dialog[open]').count(),
    'После отброшенного касания Enter активировал следующую кнопку.')
  return { before, writes, second }
}
