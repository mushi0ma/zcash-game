const save = 'zcash-game-save-v2'
const dataset = '6c420ef72c824df5c1f3348a26f4b154e0f2f146414edc38f5d170e9c5dcacce'
const defense = [['continue'], ['attack', 1, 1, 1], ['attack', 0, 1, 1], ['choose', 0], ['continue'],
  ['choose', 1], ['choose', 1], ['choose', 1], ['choose', 0]]
const acquittal = [['continue'], ['delegate'], ['attack', 0, 1, 1], ['choose', 1], ['continue'],
  ['choose', 0], ['choose', 1], ['choose', 2], ['choose', 1]]

export function casefallChecks(requireThat) {
  return ['zero', 'mid', 'heavy', 'receipts', 'glass', 'note', 'skip', 'reduce', 'no-webgl', 'no-paper'].map(name => [
    'V14-casefall-' + name, ['v2', name, 'Проверить ввод и запись', 'Восстановить без повтора'],
    context => run(context, requireThat, name), { mobile: ['zero', 'glass', 'skip', 'note'].includes(name) },
  ])
}

async function run({ page, open }, check, name) {
  const q = s => page.locator(s)
  const dialog = q('dialog.casefall')
  const en = ['heavy', 'note', 'receipts', 'no-webgl'].includes(name)
  const phone = ['zero', 'glass', 'note'].includes(name)
  await page.setViewportSize(name === 'skip' ? { width: 568, height: 320 }
    : phone ? { width: 390, height: 844 } : { width: 1024, height: 640 })
  await page.emulateMedia({ reducedMotion: name === 'reduce' ? 'reduce' : 'no-preference' })
  const actions = name === 'zero' ? acquittal : name === 'receipts' ? defense.slice(0, 1)
    : name === 'glass' ? defense.slice(0, 4) : defense
  const saved = () => page.evaluate(key => localStorage.getItem(key), save)
  await open('index.html')
  await page.evaluate(([key, dataset, actions, en, mute]) => {
    localStorage.setItem(key, JSON.stringify({ version: 2, dataset, actions }))
    localStorage.setItem('zcash-game-language', en ? 'en' : 'ru')
    if (mute) localStorage.setItem('zcash-game-audio', JSON.stringify({ muted: true }))
  }, [save, dataset, actions, en, name === 'glass'])
  if (name === 'no-paper') await page.route('**/casefall/paper.png', route => route.abort())
  if (name === 'note') await page.route('**/sounds/case-ink.wav', route => route.fulfill({ status: 404 }))
  await page.addInitScript(([key, webgl]) => {
    window.fx = { writes: 0, frames: [], sounds: [], text: [] }
    const write = Storage.prototype.setItem
    Storage.prototype.setItem = function (...args) {
      if (args[0] === key) window.fx.writes++
      return write.apply(this, args)
    }
    if (!webgl) {
      const context = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (...args) {
        return args[0] === 'webgl2' ? null : context.apply(this, args)
      }
    }
    const fill = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (...args) {
      window.fx.text.push(args[0])
      return fill.apply(this, args)
    }
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      start.apply(this, args)
      window.fx.sounds.push(this.buffer.duration)
    }
    new MutationObserver(records => {
      for (const record of records) {
        const d = record.target
        if (d.matches('dialog.casefall')) window.fx.frames.push(d.dataset.frame)
      }
    }).observe(document, { attributes: true, subtree: true, attributeFilter: ['data-frame'] })
  }, [save, name !== 'no-webgl'])
  const observe = () => page.evaluate(() => window.fx)
  await open('index.html')
  await q('body[data-phase]').waitFor()
  const before = await saved()
  const close = () => dialog.waitFor({ state: 'detached', timeout: 15000 })
  const ready = kind => q('dialog[data-film=' + kind + '][data-frame]').waitFor()
  const years = name === 'zero' ? 0 : name === 'heavy' ? 8 : 4
  const done = ['mid', 'zero', 'heavy'].includes(name)
  let writes = 0
  if (name === 'receipts') {
    await q('#investigate').click()
    const slip = id => q('[data-slip=' + id + ']').click()
    await slip('T4')
    await slip('T3')
    check(!await dialog.count(), 'Показ на несовпавших чеках')
    await slip('T3')
    await slip('T1')
    await ready('underline')
    const { text } = await observe()
    check(text.includes('T4') && text.includes('T1') && !text.includes('T2'), 'Вместо выбранной пары показана заготовка')
    await page.keyboard.press('Escape')
    await close()
    check(await q('[data-fit=pair]').isVisible(), 'Пропуск закрыл стол или потерял пару')
    await slip('T1')
    await slip('T2')
    check(!await dialog.count(), 'Карандаш вернулся при замене чека')
  } else if (name === 'glass') {
    await q('[data-next]').tap()
    await ready('glass')
    await page.setViewportSize({ width: 844, height: 390 })
    await page.touchscreen.tap(410, 120)
    await close()
    check(!(await observe()).sounds.length && await q('[data-choice]').count() === 2
      && !await q('[data-confirm-dest]').count(), 'Переход выбрал канал или включил звук')
    writes = 1
  } else if (name === 'note') {
    check(!await q('[data-memo]').count(), 'Записка до сравнения')
    await q('[data-reveal]').tap()
    await ready('ink')
    await close()
    const { text } = await observe()
    check(text.includes('Send me the key. I’ll check for myself.') && text.includes('Incoming only')
      && await q('[data-memo]').count() === 1, 'Показана другая записка')
    await q('[data-reveal]').tap()
    check(!await q('[data-memo]').count() && !await q('canvas').count(), 'При скрытии осталась запись')
    await q('[data-reveal]').tap()
    check(!await dialog.count(), 'Повтор миниатюры при повторном сравнении')
  } else {
    const reply = name === 'zero' ? '2' : name === 'heavy' ? 'silent' : '0'
    await q('[data-dispute="' + reply + '"]').click()
    check(!await dialog.count() && await saved() === before, 'Приговор до подтверждения')
    await q('[data-plead]').click()
    const court = await saved()
    if (done || name === 'skip') await ready('verdict')
    if (name === 'skip') {
      await page.touchscreen.tap(242, 145)
      await page.touchscreen.tap(242, 145)
    }
    await close()
    const { frames, text, sounds } = await observe()
    if (done) {
      const timeline = years ? 'sheets,printed,seal' : 'sheets,printed'
      const expected = en ? '8 years' : years ? '4 года' : '0 лет'
      const marks = text.filter(t => t === 'Защита оспорила' || t === 'Challenged by defense')
      check(frames.join() === timeline && text.includes(expected) && marks.length === (years === 0 ? 3 : years === 4 ? 1 : 0),
        'Срок, печать или штрихи расходятся с делом')
      check(sounds.some(s => Math.abs(s - 6.9) < .01) && sounds.filter(s => Math.abs(s - 22.5) < .01).length === 1,
        'Нет звуковой дорожки или судебная тема перезапущена')
    } else check(!frames.includes('printed') && (name === 'skip' || !frames.length), 'Пропуск или отказ не завершил показ')
    check(await q('body[data-phase=court] [data-years="' + years + '"]').isVisible()
      && await page.evaluate(() => document.activeElement.tagName === 'H1') && court === await saved(), 'Пропал приговор или фокус')
    writes = 1
  }
  const record = await saved()
  const fx = await observe()
  check(fx.writes === writes && (writes || record === before), 'Лишняя запись в v2')
  await page.reload()
  await q('body[data-phase]').waitFor()
  check(!await dialog.count() && !(await observe()).writes && record === await saved(), 'Повтор после восстановления')
  return { name, frames: fx.frames, writes, sounds: fx.sounds.length }
}
