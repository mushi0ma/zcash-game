import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { chromium } from 'playwright'
import { endings } from './story.mjs'
import { notes } from './notes.mjs'
import samples from './examples.json' with { type: 'json' }
import './examples.mjs'

async function walk(browser, base, mobile, lang) {
  const index = lang === 'ru' ? 0 : 1
  const viewport = mobile ? { width: 320, height: 568 } : { width: 1280, height: 720 }
  const page = await browser.newPage({ viewport, hasTouch: mobile, isMobile: mobile, reducedMotion: mobile ? 'reduce' : 'no-preference' })
  page.setDefaultTimeout(8000)
  const problems = []
  page.on('pageerror', error => problems.push(error.message))
  page.on('response', r => { if (!r.ok() && r.status() !== 304) problems.push(r.url()) })
  const pages = new Set(['/', '/review.css', '/review.mjs', '/story.mjs', '/notes.mjs', '/examples.json'])
  const asset = /^\/public\/(?:hunt\/(?:type|art)|assets\/casefall)\/[\w-]+\.(?:png|ttf|woff2)$/
  await page.route('**/*', route => {
    const url = route.request().url()
    const path = new URL(url).pathname
    if (url.startsWith(base) && (pages.has(path) || asset.test(path))) return route.continue()
    problems.push(url)
    return route.abort()
  })
  await page.addInitScript(() => {
    window.storageReads = 0
    Object.defineProperty(window, 'localStorage', { get() { window.storageReads++; throw Error('Preview accessed a save') } })
  })
  const q = selector => page.locator(selector)
  const numbers = async selector => (await q(selector).innerText()).match(/\d+/g).map(Number)
  const use = selector => mobile ? q(selector).tap() : q(selector).click()
  async function checkText(selector, text) {
    assert.ok(await q(selector).isVisible(), selector + ' hidden on ' + page.url())
    assert.equal(await q(selector).textContent(), text)
    await page.evaluate(async () => {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches && document.getAnimations().some(a => a.effect.getTiming().duration > 1)) throw Error('Unexpected motion on ' + location.href)
      await Promise.all([document.fonts.ready, document.querySelector('#scene img').decode()])
      if (document.documentElement.scrollWidth > innerWidth) throw Error('Horizontal overflow on ' + location.href)
    })
  }
  // A newcomer can open a specific mistake without an existing session or a visit to the game.
  await page.goto(base + '?lang=' + lang + '#hunt:target1/2')
  await q('.paper.error').waitFor()
  await checkText('.writing', notes[1].entries[1].note[index])
  await use('#epilogues')
  assert.equal(await q('[data-story]').count(), 4)
  if (!mobile) {
    await page.keyboard.press('ArrowRight')
    await checkText('.voice', endings[0].text[1][index])
    await page.keyboard.press('ArrowLeft')
  }
  assert.equal(endings.length, 4)
  for (const story of endings) {
    assert.equal(story.text.length, 2)
    const { years, kept } = samples.endings[story.id]
    for (const [step, text] of story.text.entries()) {
      await checkText('.voice', text[index])
      assert.ok((await q('#scene img').getAttribute('src')).endsWith('/' + story.images[step] + '.png'))
      const amounts = await q('.facts b').allTextContents()
      assert.equal(parseInt(amounts[0], 10), years)
      assert.equal(parseFloat(amounts[1].replace(',', '.')), kept / 1e8)
      if (mobile) await use('#forward')
      else await q('#forward').press('Enter')
    }
  }
  assert.equal(await q('#scene-picker option').count(), 13)
  const errors = []
  let variants = 0
  for (const [i, scene] of notes.entries()) {
    assert.equal(await q('#scene-picker').inputValue(), String(i))
    await checkText('.goal', scene.goal[index])
    if (scene.id === 'end') {
      // The replay explanation is common to both cases. Reload must retain the selected case.
      assert.deepEqual(await numbers('.mark'), [9, 10])
      await use('[data-entry="2"]')
      await page.reload()
      await checkText('.writing', scene.entries[2].note[index])
      await use('#prev-note')
      assert.deepEqual(await numbers('.mark'), [1, 10])
      await use('#next-note')
      assert.deepEqual(await numbers('.mark'), [9, 10])
      await use('#prev-note')
      assert.deepEqual(await numbers('.mark'), [1, 10])
      await use('#next-note')
      assert.deepEqual(await numbers('.mark'), [9, 10])
    }
    for (const [j, item] of scene.entries.entries()) {
      if (scene.entries.length > 1) await use('[data-entry="' + j + '"]')
      await checkText('.writing', item.note[index])
      variants++
      if (item.error) {
        errors.push(item.error)
        const e = samples.errors[item.error]
        assert.deepEqual(await numbers('.outcome'), [e.trustBefore, e.trustAfter, e.attemptsLeft])
      }
      if (item.example) {
        const d = samples.endings[item.example]
        assert.deepEqual(await numbers('.mark'), [d.evidence, d.years])
      }
      if (item.comparison) assert.deepEqual(await numbers('.mark'), item.comparison === 'partial' ? [8, 4] : [9, 10])
    }
    await use('#next-note')
  }
  assert.deepEqual(errors.sort(), Object.keys(samples.errors).sort())
  await checkText('.voice', endings[0].text[0][index])
  await use('#' + (index ? 'ru' : 'en'))
  await checkText('.voice', endings[0].text[0][1 - index])
  assert.equal(await page.evaluate(() => window.storageReads), 0)
  assert.deepEqual(problems, [])
  await page.close()
  console.log(lang, viewport.width, '· 8 frames, 13 goals,', variants, 'notes, 4 mistakes')
}

const server = spawn(process.execPath, ['preview.mjs', '0'], { cwd: import.meta.dirname, stdio: ['ignore', 'pipe', 'inherit'] })
let browser
try {
  const [chunk] = await once(server.stdout, 'data', { signal: AbortSignal.timeout(5000) })
  const base = chunk.toString().trim()
  assert.match(base, /^http:\/\/127\.0\.0\.1:[1-9]\d*\/$/)
  browser = await chromium.launch()
  for (const mobile of [false, true]) for (const lang of ['ru', 'en']) await walk(browser, base, mobile, lang)
} finally {
  server.kill()
  await browser?.close()
}
