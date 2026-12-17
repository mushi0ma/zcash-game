// Служебная страница без дизайна. Игре не нужна.
//   /check.html               движок и WASM работают в браузере
//   /check.html?scene=court   что view() отдаёт интерфейсу в этой сцене, параметры в src/game/scenes.ts
import { complete, judge } from '../game/court.ts'
import { newGame, view, type KeyKind } from '../game/engine.ts'
import { sceneFrom } from '../game/scenes.ts'
import { loadData } from './data.ts'

/** Все прохождения в браузере. С ключами расшифровка идёт по-настоящему. */
async function check(keys?: Record<KeyKind, string>) {
  const start = performance.now()
  const data = await loadData(keys)
  const ms = Math.round(performance.now() - start)
  const notes = data.disclose('full').txs.reduce((n, t) => n + t.notes.length, 0)
  let same: boolean | null = null
  if (data.live) {
    const saved = await loadData()
    same = (['full', 'incoming'] as const).every((k) => JSON.stringify(data.disclose(k)) === JSON.stringify(saved.disclose(k)))
  }
  const years = complete({}).map((choices) => judge({ ...newGame(), phase: 'end', choices }, data).years)
  return { live: data.live, notes, ms, same, runs: years.length, years: [Math.min(...years), Math.max(...years)] }
}

Object.assign(window, { check })
const out = document.getElementById('out')!
async function show() {
  const data = await loadData()
  const s = sceneFrom(new URLSearchParams(location.search), data)
  return s ? view(s, data) : check()
}
show().then((r) => (out.textContent = JSON.stringify(r, null, 1)), (e) => (out.textContent = `ошибка: ${e}`))
