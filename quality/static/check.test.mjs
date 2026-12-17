import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { compareDebt, shrinksCalendar } from './check.mjs'
import { debtRules, inspectSecretContents, inspectSecretPath, inspectSource } from './rules.mjs'

const read = (file) => readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8')
const append = (file, text) => inspectSource(file, `${read(file)}\n${text}\n`)

test('храповик блокирует повтор таймера и рост лимита в исходном файле', () => {
  const file = 'src/web/sound-page.ts'
  const key = `timer:${file}`
  const previous = inspectSource(file, read(file))
  const limit = previous.filter(({ rule }) => rule === 'timer').length
  const original = limit ? { [key]: limit } : {}
  const changed = append(file, 'window.setTimeout(() => document.body.remove(), 100)')
    .filter(({ rule }) => rule === 'timer')

  assert.match(compareDebt(changed, original, original).join('\n'), /\[timer\]/u)
  assert.match(compareDebt(changed, { [key]: limit + 1 }, original).join('\n'), /База выросла/u)
  assert.match(compareDebt(previous.filter(({ rule }) => rule === 'timer'), { [key]: limit + 1 }, { [key]: limit + 1 }).join('\n'), /Уменьши лимит/u)
})

test('два ложных срабатывания и обработанные исключения отсутствуют в долге', () => {
  for (const file of ['src/sound/sounds.ts', 'src/sound/player.ts']) {
    assert.ok(inspectSource(file, read(file)).every(({ rule }) => rule !== 'workaround-comment'))
  }
  for (const file of ['src/game/engine.ts', 'src/sound/player.ts', 'src/web/sound-page.ts', 'src/cli/play.ts']) {
    assert.ok(inspectSource(file, read(file)).every(({ rule }) => rule !== 'silent-catch'))
  }
})

test('копия исходника выявляет пустой catch, обход в комментарии, any и подавления', () => {
  const file = 'src/game/engine.ts'
  const original = inspectSource(file, read(file))
  const changed = append(file, [
    '// Временно обходим проверку.',
    '// @ts-expect-error',
    'const ignored = [] as Array<any>',
    '/* eslint-disable */',
    'const fake = `/* eslint-disable */ // FIXME ${ignored}`',
    'try { newGame() } catch { /* узнать причину позже */ }',
    'void Promise.reject().catch(() => {})',
  ].join('\n')).slice(original.length)

  assert.deepEqual(changed.map(({ rule }) => rule), [
    'workaround-comment', 'suppression', 'any', 'suppression', 'silent-catch', 'silent-catch',
  ])
  const forbidden = changed.filter(({ rule }) => !debtRules.has(rule))
  assert.equal(compareDebt(forbidden, {}, {}).length, 3)
})

test('клиент не обходит загрузчик, а домен не зависит от клиента', () => {
  const client = append('src/web/check.ts', [
    "import owners from '../../data/cast.json'",
    "export * from '../game/content.ts'",
    "void import('/data/disclosures.json?raw')",
    "void import.meta.glob(['../../data/scenario.json'])",
  ].join('\n'))
  const domain = append('src/game/engine.ts', [
    "type BrowserData = typeof import('../web/data.ts')",
    "import { readFileSync } from 'node:fs'",
  ].join('\n'))
  assert.equal(client.filter(({ rule }) => rule === 'import-boundary').length, 4)
  assert.equal(domain.filter(({ rule }) => rule === 'import-boundary').length, 2)
  assert.ok(inspectSource('src/web/data.ts', read('src/web/data.ts')).every(({ rule }) => rule !== 'import-boundary'))
})

test('отрисовка получает проекцию, но не управляет партией, данными или звуком', () => {
  const inspect = code => inspectSource('src/web/scene/camera.ts', code).map(site => site.rule)
  for (const code of [
    "import { PHASES, type View, projectScene as project } from '../../game/engine.ts'",
    "import { addresses as seen, type Frame } from '../../game/session.ts'",
    "import type * as Engine from '../../game/engine.ts'",
    "export type { Frame } from '../../game/session.ts'",
    "type View = import('../../game/engine.ts').View",
    "import { waapi } from 'animejs/waapi'",
    "import '../poster.css'",
    "import { drawDiagram } from '../board.ts'",
    "const art = import.meta.glob('../art/*.webp')",
    "events.dispatch('frame')",
  ]) assert.deepEqual(inspect(code), [], code)

  for (const code of [
    "import { PHASES, act as projectScene } from '../../game/engine.ts'",
    "import { Session as addresses } from '../../game/session.ts'",
    "import * as engine from '../../game/engine.ts'",
    "import game, { type View } from '../../game/engine.ts'",
    "export { Session } from '../../game/session.ts'",
    "export * from '../game-save.ts'",
    "import { openGame } from '../game-save.ts'",
    "import { createSound } from '../../sound/player.ts'",
    "import '../main.ts'",
    "void import('/src/web/data.ts?raw')",
    "void import('../' + source)",
    "void import.meta.glob(['../*.ts'])",
    "require('../../game/session.js')",
  ]) assert.deepEqual(inspect(code), ['import-boundary'], code)

  assert.deepEqual(inspectSource('src/web/main.ts', "import { openGame } from './game-save.ts'"), [])
})

test('проверка обнаруживает секреты в копии документа и не печатает значения', () => {
  const file = 'docs/DATA.md'
  const example = `uivktest1${'q'.repeat(64)}`
  const doc = read(file)
  assert.deepEqual(inspectSecretContents(file, doc), [])
  const findings = inspectSecretContents(file, `${doc}\n${example}\n`)
  assert.equal(findings.length, 1)
  assert.match(findings[0], /docs\/DATA\.md:\d+ \[секрет\]/u)
  assert.ok(!findings[0].includes(example))
  assert.match(inspectSecretPath('data/player_main.uivk'), /\[секрет\]/u)
  assert.ok(!inspectSecretPath(`data/${example}.uivk`).includes(example))
})

test('известные расхождения календаря можно только убирать', () => {
  const issue = { rule: 'vin-order', spend: { id: 'a', day: 1 } }
  assert.ok(shrinksCalendar([issue], []))
  assert.ok(shrinksCalendar([issue], [structuredClone(issue)]))
  assert.ok(!shrinksCalendar([issue], [issue, issue]))
  assert.ok(!shrinksCalendar([issue], [{ ...issue, spend: { id: 'a', day: 2 } }]))
})
