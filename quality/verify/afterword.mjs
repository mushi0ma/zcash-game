const key = 'zcash-game-save-v2'
const dataset = '6c420ef72c824df5c1f3348a26f4b154e0f2f146414edc38f5d170e9c5dcacce'
const first = ['continue'], timur = ['attack', 0, 1, 1]
const letters = [first, ['attack', 1, 1, 1], timur, ['choose', 0], ['continue'], ['choose', 1], ['choose', 1]]
const delegated = [first, ['delegate'], timur, ['choose', 1], ['continue'], ['choose', 0], ['choose', 0]]
const incoming = [...letters, ['choose', 1], ['choose', 0]]
const final = (prefix, dispute) => [...prefix, ['dispute', dispute], ['continue']]

// Независимые записи v2. Входящего ключа хватило в B40, а в B41 видимый вывод не привёл к изъятию.
const cases = {
  full: { actions: final([...delegated, ['choose', 1]], 0), years: 9, kept: '0', shots: ['damir-05', 'defense-sheet'],
    lines: [['изъять деньги', 'вернут'], ['seize it', 'money back']] },
  closed: { actions: final([...delegated, ['choose', 2]], 2), years: 1, kept: '0.01386', shots: ['apartment-outside', 'apartment-inside'],
    lines: [['изъять не смогли', 'потеряли'], ['seize the money', 'lost']] },
  needless: { actions: final([...letters, ['choose', 0], ['choose', 0], ['choose', 0]], 1), years: 10, kept: '0', shots: ['court-04', 'court-04'],
    lines: [['других улик', 'чек'], ['other evidence', 'receipt']] },
  partial: { actions: final(incoming, 1), years: 4, kept: '0.0196', shots: ['damir-witness', 'defense-sheet'],
    lines: [['не видно', 'копии заявления'], ['far as I can see', 'complaint']] },
}

const notes = '[data-reader-open=notes]:visible'
const epilogue = '[data-reader-open=epilogue]'
const reader = 'dialog.afterword-reader'
const next = reader + ' [data-read=next]'
const close = reader + ' [data-read=close]'

export function afterwordChecks(check) {
  return [
    ...Object.entries(cases).map(([story, sample]) => {
      const mobile = story === 'closed' || story === 'full'
      return ['V15-afterword-' + story, ['v2', story, 'RU → EN', 'Два кадра и возврат', 'Сверка записи'],
        ctx => ending(ctx, check, story, sample, mobile), { mobile }]
    }),
    ['V15-notes-disclosure', ['v2', 'Защита', 'Раскрыть', 'Скрыть', 'Старая кнопка'], ctx => disclosure(ctx, check)],
    ['V15-notes-letter', ['v2', 'Марат', 'Неверная дата', 'Отметить чек', 'Записки', 'Escape'], ctx => letter(ctx, check)],
  ]
}

async function prepare({ page, open }, check, actions, phase, mobile = false) {
  const save = JSON.stringify({ version: 2, dataset, actions })
  await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 1280, height: 720 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(([key, save]) => {
    localStorage.setItem(key, save)
    window.readingWrites = 0
    for (const method of ['setItem', 'removeItem', 'clear']) {
      const write = Storage.prototype[method]
      Storage.prototype[method] = function (...args) {
        if (this === localStorage && (method === 'clear' || args[0] === key)) window.readingWrites++
        return write.apply(this, args)
      }
    }
  }, [key, save])
  await open('index.html')
  const q = selector => page.locator(selector)
  const snapshot = () => page.evaluate(key => [localStorage.getItem(key), window.readingWrites], key)
  await q('body[data-phase="' + phase + '"]').waitFor()
  async function unchanged(expected = save, writes = 0) {
    const [bytes, count] = await snapshot()
    check(bytes === expected && count === writes, 'Чтение изменило запись v2 или повторно записало те же данные.')
  }
  async function shown(step) {
    await q(reader + '[open][data-reading=' + step + ']').waitFor()
    check(await q('[data-reader-body]').evaluate(el => el.scrollWidth <= el.clientWidth + 1),
      'Текст листа вышел за границы экрана.')
  }
  await unchanged()
  return { q, shown, unchanged, snapshot }
}

async function ending(ctx, check, story, sample, mobile) {
  const { page } = ctx
  const { q, shown, unchanged } = await prepare(ctx, check, sample.actions, 'end', mobile)
  const open = q(epilogue)
  const use = button => mobile ? button.tap() : button.click()
  check(await q('[data-ending=' + story + ']').isVisible(), 'Загружен другой финал.')
  for (const [index, language] of ['ru', 'en'].entries()) {
    if (index) await q('#language-en').click()
    await use(open)
    async function frame(n) {
      await shown(n ? 'second' : 'first')
      const facts = await q('.epilogue-facts b').allTextContents()
      const years = sample.years
      const unit = language === 'en' ? years === 1 ? 'year' : 'years' : years === 1 ? 'год' : years === 4 ? 'года' : 'лет'
      const image = q('.epilogue-art img')
      await image.evaluate(img => img.decode())
      check(await q('.epilogue-frame[data-story=' + story + ']').isVisible()
        && (await image.getAttribute('src')).endsWith('/' + sample.shots[n] + '.png')
        && (await q('.epilogue-voice').innerText()).includes(sample.lines[index][n])
        && facts[0] === years + ' ' + unit && facts[1] === (index ? sample.kept : sample.kept.replace('.', ',')) + ' TAZ',
      'Кадр, реплика, срок или остаток не совпадают с текущим делом.')
    }
    await frame(0)
    const stale = await q(next).elementHandle()
    if (!mobile && index === 0) await q(next).dblclick({ delay: 16 })
    else await use(q(next))
    await stale.evaluate(b => b.click())
    await stale.dispose()
    await frame(1)
    if (index) await page.keyboard.press('ArrowLeft')
    else await use(q(reader + ' [data-read=back]'))
    await frame(0)
    await page.keyboard.press('ArrowRight')
    await shown('second')
    await q(next).press('Enter')
    check(!await q(reader).count() && await q(epilogue + ':focus').count(), 'Чтение не вернуло фокус к эпилогу.')
    await unchanged()
  }
  if (story === 'partial') {
    const original = await open.elementHandle()
    await q('[data-play-again]').click()
    await q('[data-replay=defense]').click()
    await q('body[data-phase=defense]').waitFor()
    await original.evaluate(b => b.click())
    await original.dispose()
    check(!await q(reader + ', ' + epilogue).count(), 'Старый эпилог открылся в защите копии.')
    await q('[data-dispute=silent]').click()
    await q('[data-plead]').click()
    await q('body[data-phase=court]').waitFor()
    check(!await open.count(), 'Эпилог доступен до финала.')
    await q('[data-next]').click()
    await open.click()
    await shown('first')
    check(await q('.epilogue-frame[data-story=needless]').isVisible()
      && await q('.epilogue-facts b').first().innerText() === '8 years', 'В копии показан исходный финал.')
    await q(close).click()
    await q('[data-return-original]').click()
    await open.click()
    check(await q('.epilogue-frame[data-story=partial]').isVisible()
      && await q('.epilogue-facts b').first().innerText() === '4 years', 'Копия подменила первоначальный эпилог.')
    await page.keyboard.press('Escape')
    await unchanged()
  }
  return { story, languages: 2, writes: 0 }
}

async function disclosure(ctx, check) {
  const { page } = ctx
  const { q, shown, unchanged } = await prepare(ctx, check, incoming, 'defense')
  await q('#language-en').click()
  const hidden = async () => {
    await q(notes).click()
    await shown('notes')
    check(!await q('[data-memo], [data-note-tab], ' + epilogue).count()
      && !/memo|after disclosure/i.test(await q(reader).innerText()), 'Закрытая записка доступна в защите.')
    await page.keyboard.press('Escape')
  }
  await hidden()
  await q('[data-reveal]').click()
  const stale = await q(notes).elementHandle()
  await q(notes).click()
  await shown('notes')
  await q('[data-note-tab="1"]').click()
  check(await q('[data-memo]').count() === 1 && /memo/.test(await q('.field-text').innerText()),
    'После раскрытия нет объяснения записки к платежу.')
  await q(close).click()
  await q('[data-reveal]').click()
  await stale.evaluate(b => b.click())
  await stale.dispose()
  check(!await q(reader).count(), 'Кнопка из раскрытой версии дела повторно открыла записку.')
  await hidden()
  await unchanged()
  return { disclosure: [false, true, false], writes: 0 }
}

async function letter(ctx, check) {
  const { page } = ctx
  const { q, shown, unchanged, snapshot } = await prepare(ctx, check, [first], 'hunt:target1')
  await q('#investigate').click()
  await q('[data-journal]').click()
  await q('[data-letter]').click()
  for (const [name, value] of Object.entries({ as: 'A2', amount: '800000', day: '2026-02-23' })) {
    await q('select[name=' + name + ']').selectOption(value)
  }
  await q('form [type=submit]').click()
  await unchanged()
  await q('[data-send]').click()
  const [saved, count] = await snapshot()
  check(count === 1 && /50 → 40/.test(await q('#feedback').innerText()), 'Не показано изменение доверия после ошибки.')
  await q(notes).click()
  await shown('notes')
  check(/23\.02\.2026/.test(await q('.field-mark').innerText()) && /счёта/.test(await q('.field-text').innerText())
    && /40\D+2$/.test(await q('.field-result').innerText()), 'Пропала неверная дата, причина или цена ошибки.')
  await q(close).click()
  await q('#investigate').click()
  await q('[data-slip=T1]').click()
  await q('#toolbar ' + notes).click()
  await shown('notes')
  await page.keyboard.press('Escape')
  check(!await q(reader).count() && await q('dialog[open][data-mode=receipts] [data-slip=T1][aria-pressed=true]').isVisible()
    && await q('#toolbar [data-reader-open=notes]:focus').count(), 'Escape закрыл стол, потерял выбранный чек или фокус.')
  await unchanged(saved, 1)
  return { letterWrites: 1, readingWrites: 0 }
}
