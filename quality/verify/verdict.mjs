const save = 'zcash-game-save-v2'
// Two successful letters and an incoming key. The same case yields 4 years or 8 with silence.
const defense = {
  version: 2, dataset: '6c420ef72c824df5c1f3348a26f4b154e0f2f146414edc38f5d170e9c5dcacce',
  actions: [['continue'], ['attack', 1, 1, 1], ['attack', 0, 1, 1], ['choose', 0], ['continue'],
    ['choose', 1], ['choose', 1], ['choose', 1], ['choose', 0]],
}

export function verdictChecks(requireThat) {
  return ['dawn', 'night', 'skip', 'reduce'].map(mode => [
    'V14-verdict-' + mode, ['Защита', 'Приговор', mode, 'Перезагрузка', 'Разбор'],
    context => check(context, requireThat, mode), { mobile: mode === 'skip' || mode === 'night' },
  ])
}

async function check({ page, open }, requireThat, mode) {
  const q = selector => page.locator(selector)
  const isNight = mode === 'night'
  const full = mode === 'dawn' || isNight
  const years = isNight ? 8 : 4
  const viewport = isNight ? [390, 844] : mode === 'skip' ? [568, 320] : mode === 'reduce' ? [320, 568] : [1440, 900]
  await page.setViewportSize({ width: viewport[0], height: viewport[1] })
  await page.emulateMedia({ reducedMotion: mode === 'reduce' ? 'reduce' : 'no-preference' })
  await open('index.html')
  await page.evaluate(([key, start, en]) => {
    localStorage.setItem(key, JSON.stringify(start))
    localStorage.setItem('zcash-game-language', en ? 'en' : 'ru')
  }, [save, defense, isNight])
  await page.addInitScript(key => {
    window.order = []
    window.writes = 0
    const write = Storage.prototype.setItem
    Storage.prototype.setItem = function (...args) {
      if (args[0] === key) window.writes++
      return write.apply(this, args)
    }
    document.addEventListener('animationstart', event => {
      const name = event.animationName
      if (name === 'roll-call' && event.target.matches('.sentence-row')) window.order.push(event.target.dataset.chargeId)
      if (name === 'sentence-print' || name === 'seal-hit') window.order.push(name)
      if (name === 'pronounce') window.opaque = getComputedStyle(event.target).opacity === '1'
    })
  }, save)
  await open('index.html')
  const dialog = q('.pronouncement[open]')
  await q(isNight ? '[data-dispute=silent]' : '[data-dispute="0"]').click()
  requireThat(!await dialog.count() && await page.evaluate(() => window.writes === 0), 'Оглашение или запись до ответа.')
  await q('[data-plead]').click()
  await q('body[data-phase=court]').waitFor()
  const recorded = () => page.evaluate(key => localStorage.getItem(key), save)
  const before = await recorded()
  if (mode !== 'reduce') {
    await dialog.waitFor()
    const ink = await q('.sentence-row[data-struck]').evaluateAll(rows => rows.map(row => row.dataset.chargeId))
    requireThat(await dialog.getAttribute('data-light') === (isNight ? 'night' : 'dawn')
      && await q('.sentence-term').textContent() === (isNight ? '8 years' : '4 года')
      && ink.join() === (isNight ? '' : 'laundering'), 'Неверный срок, свет или перечёркнутый пункт.')
    if (mode === 'skip') {
      const box = await q('[data-next]').boundingBox()
      const point = box && box.y + box.height / 2 < viewport[1] ? [box.x + box.width / 2, box.y + box.height / 2] : [140, 190]
      await page.touchscreen.tap(...point)
      await page.touchscreen.tap(...point)
    }
  }
  await dialog.waitFor({ state: 'detached' })
  const { order, opaque, writes, focus } = await page.evaluate(() => ({
    order: window.order, opaque: window.opaque, writes: window.writes, focus: document.activeElement.tagName,
  }))
  if (full) {
    requireThat(opaque && order.join() === 'fraud1,fraud2,laundering,group,sentence-print,seal-hit',
      'Срок показан до обвинений или нарушен порядок оглашения.')
  } else {
    requireThat(!order.includes('sentence-print') && (mode !== 'reduce' || !order.length && !opaque),
      'Пропуск или уменьшение движения не остановили оглашение.')
  }
  requireThat(focus === 'H1' && writes === 1 && before === await recorded()
    && await q('body[data-phase=court] [data-years="' + years + '"]').isVisible(),
  'Оглашение изменило приговор, фокус или запись.')
  await page.reload()
  await q('body[data-phase=court]').waitFor()
  await q(isNight ? '#language-ru' : '#language-en').click()
  requireThat(!await dialog.count() && before === await recorded(), 'Повтор при загрузке или смене языка.')
  await q('[data-next]').press('Enter')
  await q('body[data-phase=end] [data-play-again]').waitFor()
  requireThat(!await dialog.count(), 'Повтор оглашения на разборе.')
  return { mode, years, order, writes, focus }
}
