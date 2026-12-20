const saveKey = 'zcash-game-save-v2'
const save = page => page.evaluate(key => localStorage.getItem(key), saveKey)

export async function openJournal(page, requireThat, use) {
  const prior = await save(page)
  const phase = await page.locator('body').getAttribute('data-phase')
  const mode = phase === 'hunt:target1' ? 'receipts' : 'theory'
  await use('#investigate')
  const entry = 'dialog[open][data-mode=' + mode + '] [data-journal]'
  requireThat(await page.locator(entry).isVisible() && await save(page) === prior,
    'Из расследования ' + phase + ' нет входа в журнал или просмотр записал ход.')
  await use(entry)
  requireThat(await page.locator('dialog[open][data-mode=journal]').isVisible() && await save(page) === prior,
    'Не открылся журнал платежей или при открытии изменилось сохранение.')
}

function controls(page, requireThat) {
  const q = selector => page.locator(selector)
  const click = selector => q(selector).click()
  const phase = scene => q('body[data-phase="' + scene + '"]').waitFor()
  const journal = () => openJournal(page, requireThat, click)
  const letter = async tries => {
    await journal()
    await click('[data-letter]')
    requireThat((await q('#tries').innerText()).includes('Попытки · ' + tries), 'Изменилось число оставшихся попыток.')
  }
  const fill = async (as, amount, day) => {
    for (const [name, value] of Object.entries({ as, amount, day })) await q('select[name=' + name + ']').selectOption(value)
  }
  const send = async () => {
    const before = await save(page)
    const draft = await q('form select').evaluateAll(list => list.map(field => field.selectedOptions[0].text))
    await click('form [type=submit]')
    const preview = q('form .summary')
    requireThat(await preview.isVisible() && draft.length === 3
      && JSON.stringify(await preview.locator('.field strong').allInnerTexts()) === JSON.stringify(draft),
      'Перед отправкой должны быть видны выбранные адрес, сумма и день.')
    requireThat(await save(page) === before, 'Предпросмотр письма записал ход до подтверждения.')
    await click('[data-send]')
  }
  const compare = async () => {
    await journal()
    await click('[data-compare]')
    await click('[data-pick=A4]')
    await click('[data-pick=A2]')
    await click('[data-check]')
  }
  return { q, click, phase, journal, letter, fill, send, compare }
}

async function verifyIntro(page, requireThat) {
  const q = selector => page.locator(selector)
  const language = () => q('html').getAttribute('lang')
  await q('#continue').waitFor()
  requireThat(await language() === 'ru' && await page.title() === 'Первая охота', 'Без настройки пролог должен открываться по-русски.')
  await q('#language-en').press('Enter')
  requireThat(await language() === 'en' && await page.title() === 'The First Hunt' && await save(page) === null,
    'Смена языка должна сразу обновить пролог без записи хода.')
  await page.route(/\/scenario-[^/]+\.json$/, route => route.abort(), { times: 1 })
  await page.reload()
  await page.getByRole('button', { name: 'Try again' }).click()
  await q('#continue').waitFor()
  requireThat(await language() === 'en' && await q('#language-en').getAttribute('aria-pressed') === 'true'
    && !/[а-яё]/i.test(await q('body').innerText()) && /Zcash testnet/.test(await q('#intro-source').innerText())
    && (await q('#operations span').allInnerTexts()).join('|') === 'Transaction 01 · Shielded|Transaction 02 · Shielded',
    'После повтора нужны английский пролог, источник и только две закрытые операции.')
  await q('#language-ru').click()
  requireThat(await language() === 'ru' && await q('#continue').innerText() === 'Начать охоту',
    'Не удалось вернуться на русский.')
  await q('#language-en').click()
  await page.reload()
  await q('#continue').waitFor()
  requireThat(await language() === 'en' && await save(page) === null, 'При перезагрузке потерян язык или записан лишний ход.')
}

export async function verifyHunt({ page, open }, requireThat) {
  const { q, click, phase, journal, letter, fill, send, compare } = controls(page, requireThat)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open('index.html')
  await verifyIntro(page, requireThat)
  await click('#language-ru')
  await click('#continue')
  await phase('hunt:target1')
  requireThat(await q('html').getAttribute('lang') === 'ru' && await q('#language').isHidden(),
    'При переходе к Марату должен открыться русскоязычный экран охоты.')
  await letter(3)
  await fill('A2', '800000', '2026-02-23')
  await send()
  requireThat(await q('#feedback').isVisible() && (await q('#feedback').innerText()).trim(), 'Пропущен отклик на неверное письмо.')
  const miss = await save(page)
  await page.reload()
  await phase('hunt:target1')
  await letter(2)
  await fill('A2', '800000', '2026-02-23')
  requireThat(await q('form [type=submit]').isDisabled() && await page.getByText(/Такое письмо уже отправляли/).isVisible()
    && await save(page) === miss, 'Повтор письма должен быть объяснён и заблокирован без расхода попытки.')
  await q('select[name=day]').selectOption('2026-03-03')
  await send()
  await phase('hunt:target2')

  const before = await save(page)
  requireThat(!await q('#finding').isVisible(), 'Общий вход появился до сопоставления.')
  await journal()
  requireThat(await q('[data-tx]').count() === 5, 'На входе к Тимуру нужны пять операций.')
  await q('[data-tx=T5]').press('Enter')
  requireThat(await q('[data-address=A1]').isVisible() && await q('[data-address=A4]').isVisible()
    && !/95\s*%/.test(await q('dialog').innerText()), 'T5 должен показывать два входа без веса неподтверждённой связи.')
  await click('[data-confirm]')
  requireThat(/95\s*%/.test(await q('dialog').innerText()), 'После сопоставления T5 не появился вес версии.')
  await click('[data-return]')
  const linked = await save(page)
  requireThat(linked !== before && await q('#finding').isVisible(), 'Связь A1 и A4 не сохранилась при возврате к сцене.')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await phase('hunt:target2')
  requireThat(await q('#finding').isVisible() && await save(page) === linked, 'После перезагрузки пропала находка или изменился журнал.')
  await compare()
  requireThat((await q('dialog').innerText()).includes('В открытых операциях общего входа пока нет')
    && await save(page) === linked, 'Пара A4 и A2 преждевременно подтверждена или записана.')
  await page.keyboard.press('Escape')
  await journal()
  await click('[data-tx=T5]')
  await click('[data-address=A4]')
  await click('[data-open]')
  requireThat(await q('dialog[open][data-mode=journal] [data-opened=A4]').isVisible() &&
    (await q('[data-guide]').innerText()).includes('T7') && await q('[data-tx]').count() === 7,
    'При открытии A4 потерян журнал или подсказка о новом общем входе.')
  await page.keyboard.press('Escape')
  const offersA2 = () => q('select[name=as]').evaluate(select =>
    Array.from(select.options).some(option => option.value === 'A2' && !option.disabled))
  await letter(3)
  requireThat(await offersA2(), 'До подтверждения второй связи адрес A2 должен быть доступен для письма.')
  await page.keyboard.press('Escape')
  await compare()
  requireThat(/95\s*%/.test(await q('dialog').innerText()), 'После открытия A4 не удалось подтвердить A4 и A2.')
  await click('[data-return]')
  await letter(3)
  requireThat(!await offersA2(), 'После подтверждения цепочки свой адрес A2 остался в кандидатах.')
  await fill('A3', '1200000', '2026-03-17')
  await send()
  await phase('receive')
  const finalSave = await save(page)
  requireThat(JSON.parse(finalSave).actions.map(([type]) => type).join() === 'continue,attack,attack,link,open,link,attack',
    'Журнал должен содержать только семь принятых ходов от пролога до решения о получении.')
  await page.reload()
  await phase('receive')
  requireThat(await save(page) === finalSave, 'При восстановлении за границей охоты изменилось сохранение.')
  return { actions: 7, duplicateBlocked: true, triesAfterLinks: 3, restored: ['hunt:target1', 'hunt:target2', 'receive'] }
}

export async function verifyEnglishScreen(page, requireThat, originalMemos = []) {
  let visible = await page.locator('body').innerText()
  for (const memo of originalMemos) visible = visible.replace(memo, '')
  const labels = await page.evaluate(() => Array.from(document.querySelectorAll('[title],[aria-label],[aria-valuetext],[alt]'))
    .filter(el => el.getClientRects().length && el.lang !== 'ru')
    .flatMap(el => ['title', 'aria-label', 'aria-valuetext', 'alt'].map(name => el.getAttribute(name))).join(' '))
  requireThat(await page.locator('html').getAttribute('lang') === 'en' && !/[а-яё]/i.test(visible + labels + await page.title()),
    'В английской сцене остались русские подписи.')
}

export async function verifyEnglishHunt({ page, open }, requireThat) {
  const { q, phase, click, fill, send, journal } = controls(page, requireThat)
  const english = () => verifyEnglishScreen(page, requireThat)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open('index.html')
  await q('#continue').waitFor()
  await click('#language-en')
  await click('#continue')
  await phase('hunt:target1')
  await english()
  const first = await save(page)
  await click('#menu')
  await click('#language-ru')
  requireThat(await q('#hero').innerText() === 'Марат' && await q('[data-resume]').isVisible(),
    'Смена языка должна обновить меню и сцену без закрытия.')
  await q('#language-en').press('Enter')
  await english()
  await click('[data-resume]')
  requireThat(await save(page) === first && await q('#hero').innerText() === 'Marat', 'Смена языка изменила ход.')
  await journal()
  await english()
  await click('[data-letter]')
  await fill('A2', '800000', '2026-02-23')
  requireThat(await q('select[name=amount] option:checked').innerText() === '0.008 TAZ'
    && await q('select[name=day] option:checked').innerText() === '23 Feb 2026', 'Неверная дата или сумма на английском.')
  await send()
  await english()
  const miss = await save(page)
  await page.reload()
  await phase('hunt:target1')
  await journal()
  await click('[data-letter]')
  await fill('A2', '800000', '2026-02-23')
  await english()
  requireThat(await q('form [type=submit]').isDisabled() && /invoice/.test(await q('#tried').innerText())
    && await save(page) === miss, 'После загрузки потеряна причина отказа или разрешён повтор.')
  await click('[data-guide]')
  await click('[data-lead]')
  await english()
  await click('[data-pattern]')
  await phase('hunt:target2')
  await english()
  await journal()
  for (const tx of ['T5', 'T7']) {
    await click('[data-tx=' + tx + ']')
    requireThat(!await q('.proof').count(), 'В английской версии преждевременно показана связь.')
    await click('[data-confirm]')
    await english()
    const evidence = await q('.proof').innerText()
    requireThat(/95\s*%/.test(evidence) && evidence.includes('same transaction'),
      'Нет основания или веса связи в английской охоте.')
    if (tx === 'T5') {
      await click('[data-address=A4]')
      await click('[data-open]')
      await english()
    }
  }
  await click('[data-return]')
  await click('#call')
  await click('[data-negotiate]')
  await english()
  requireThat(/viewing key/i.test(await q('dialog').innerText()), 'Условия обещания не объясняют ключ просмотра.')
  await click('[data-pact]')
  await phase('receive')
  await english()
  requireThat((await q('#feedback').innerText()).includes('promised') &&
    JSON.parse(await save(page)).actions.map(([type]) => type).join() === 'continue,attack,pattern,link,open,link,pact',
    'Потеряна граница перевода или неверен порядок ходов.')
  return { language: 'en', restored: true, actions: 7, next: 'receive' }
}

export async function verifyHuntBlocked({ page, open }, requireThat) {
  const { q, click, phase, letter, fill, send } = controls(page, requireThat)
  await page.setViewportSize({ width: 320, height: 568 })
  await open('index.html')
  await q('#continue').waitFor()
  await page.evaluate(key => localStorage.setItem(key, '{'), saveKey)
  await page.reload()
  const status = q('#save-status')
  await status.waitFor()
  requireThat((await status.innerText()).trim(), 'Ошибка сохранения осталась без пояснения.')
  await click('#language-en')
  requireThat(/original save is intact/.test(await status.innerText()) && await save(page) === '{',
    'Переключение языка должно перевести предупреждение и сохранить повреждённую запись.')
  await click('#language-ru')
  await click('#continue')
  for (const [index, day] of ['2026-02-23', '2026-03-03', '2026-03-10'].entries()) {
    await phase('hunt:target1')
    await letter(3 - index)
    await fill('A3', '300000', day)
    await send()
  }
  await phase('hunt:target2')
  requireThat(await q('#feedback').isVisible() && /попыт/i.test(await q('#feedback').innerText()),
    'После третьей ошибки не видно сообщения об исчерпании попыток.')
  await letter(3)
  requireThat(await save(page) === '{', 'Переход к Тимуру затёр повреждённое сохранение.')
  return { warning: true, previousIntact: true, failedLetters: 3, nextTries: 3 }
}
