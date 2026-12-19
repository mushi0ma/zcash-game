import { openJournal } from './hunt.mjs'

const key = 'zcash-game-save-v2'

export function audioChecks(requireThat) {
  return ['play', 'muted', 'missing'].map(mode => [
    'V4-game-audio-' + mode,
    ['Пролог', 'Улика', 'Поручения', 'Защита', 'Суд', 'Разбор', 'Восстановление'],
    context => run(context, requireThat, mode), { mobile: mode === 'muted' },
  ])
}

async function run({ page, open }, requireThat, mode) {
  const desktop = mode === 'play'
  await page.setViewportSize(desktop ? { width: 1440, height: 900 } : { width: 320, height: 568 })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const requests = []
  page.on('request', request => {
    const path = new URL(request.url()).pathname
    if (path.includes('/sounds/')) requests.push(path.split('/').at(-1))
  })
  if (mode === 'missing') await page.route('**/sounds/*', route => route.fulfill({ status: 404 }))
  await page.addInitScript(() => {
    window.played = []
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      start.apply(this, args)
      window.played.push({ seconds: this.buffer.duration, loop: this.loop })
    }
  })
  const q = selector => page.locator(selector)
  let previousTap = -Infinity
  async function click(selector) {
    if (mode !== 'muted') return q(selector).click()
    // На телефоне кнопки соседних сцен могут совпадать. V9 отдельно проверяет двойное касание.
    await page.waitForFunction(at => performance.now() - at >= 350, previousTap)
    await q(selector).tap()
    previousTap = await page.evaluate(() => performance.now())
  }
  const log = () => page.evaluate(() => window.played)
  const save = () => page.evaluate(k => localStorage.getItem(k), key)
  await open('index.html')
  await q('#continue').waitFor()
  if (!desktop) await click('#language-en')
  await click('#sound-settings')
  if (mode === 'muted') await click('[data-mute]')
  await click('[data-audio-close]')
  requireThat(!requests.length && !await save(), 'До начала игры загрузился звук или записался ход.')
  await click('#continue')
  await openJournal(page, requireThat, click)
  await click('[data-tx=T1]')
  if (desktop) {
    await page.waitForFunction(() => window.played.length >= 2)
    const starts = await log()
    requireThat(starts.filter(s => s.loop && Math.abs(s.seconds - 24) < .01).length === 1
      && starts.filter(s => !s.loop && Math.abs(s.seconds - .56) < .01).length === 1,
    'При открытии платежа ожидалась одна петля расследования и один шелест.')
  }
  await page.keyboard.press('Escape')
  for (let i = 0; i < 2; i++) {
    await click('#call')
    await click('[data-unconditional]')
    await click('[data-handoff]')
  }
  for (const selector of ['[data-choice=fresh]', '[data-next]', '[data-choice=drop]', '[data-confirm-dest]',
    '[data-choice=together]', '[data-choice=full]', '[data-choice=stay]', '[data-choice=later]']) await click(selector)
  await q('body[data-phase=defense]').waitFor()
  if (desktop) await page.waitForFunction(() => window.played.some(s => s.loop && Math.abs(s.seconds - 22.5) < .01))
  const before = await save()
  await click('#sound-settings')
  if (desktop) {
    await q('[data-volume=master]').fill('37')
    await click('[data-mute]')
    await click('[data-mute]')
  }
  await click('[data-audio-close]')
  await click('[data-reveal]')
  await click('[data-reveal]')
  requireThat(before === await save(), 'Настройки звука или сравнение записали ход.')
  for (const selector of ['[data-dispute=silent]', '[data-plead]', '[data-next]']) await click(selector)
  await q('body[data-phase=end] [data-ending]').waitFor()
  const played = await log()
  const files = mode === 'muted' ? [] : ['court.ogg', 'evidence-open.wav', 'investigation.ogg', 'verdict-print.wav', 'verdict-stamp.wav']
  requireThat(requests.sort().join() === files.join(), 'Ожидалась одна загрузка на файл и ни одной в тихом режиме.')
  if (desktop) {
    const hits = played.filter(s => !s.loop).map(s => Math.round(s.seconds * 1000))
    requireThat(hits.join() === '560,320,500', 'Ожидались лист, впечатка срока и штамп по одному разу.')
  }
  requireThat(played.length === (desktop ? 5 : 0), 'Лишний запуск записи или перезапуск музыки.')
  const final = await save()
  await page.reload()
  previousTap = -Infinity
  await q('body[data-phase=end]').waitFor()
  await click('#sound-settings')
  requireThat(!((await log()).length) && before !== final && await save() === final,
    'При восстановлении запустился звук или изменилось сохранение.')
  requireThat(await q('[data-mute]').getAttribute('aria-checked') === String(mode !== 'muted')
    && (!desktop || await q('[data-volume=master]').inputValue() === '37'), 'Пропали звуковые настройки.')
  return { mode, files, played }
}
