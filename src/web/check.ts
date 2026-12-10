// Служебная страница без дизайна: доказывает, что движок и WASM работают в браузере. Игре не нужна.
import { complete, judge } from '../game/court.ts'
import type { KeyKind } from '../game/engine.ts'
import { loadData } from './data.ts'

/** Все прохождения в браузере. С ключами расшифровка идёт по-настоящему. */
async function check(keys?: Record<KeyKind, string>) {
  const data = await loadData(keys)
  const saved = await loadData()
  const start = performance.now()
  const notes = data.disclose('full').txs.reduce((n, t) => n + t.notes.length, 0)
  const ms = Math.round(performance.now() - start)
  const same = (['full', 'incoming'] as const).every((k) => JSON.stringify(data.disclose(k)) === JSON.stringify(saved.disclose(k)))
  const years = complete({}).map((choices) => judge({ phase: 'end', choices, wrong: { target1: [], target2: [] }, dispute: null }, data).years)
  return { live: data.live, notes, ms, same, runs: years.length, years: [Math.min(...years), Math.max(...years)] }
}

Object.assign(window, { check })
const out = document.getElementById('out')!
check().then((r) => (out.textContent = JSON.stringify(r, null, 1)), (e) => (out.textContent = `ошибка: ${e}`))
