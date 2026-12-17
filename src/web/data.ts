// Загрузка данных в браузере. Пути через import.meta.url: сборщик сам положит файлы в dist.
import type { Disclosure, RevealModule } from '../core/types.ts'
import type { GameData, KeyKind } from '../game/engine.ts'

const FILES = {
  steps: new URL('../../data/scenario.json', import.meta.url),
  txids: new URL('../../data/txids.json', import.meta.url),
  ledger: new URL('../../data/ledger.json', import.meta.url),
  cast: new URL('../../data/cast.json', import.meta.url),
  saved: new URL('../../data/disclosures.json', import.meta.url),
}
const RAW = new URL('../../data/raw.json', import.meta.url)
// Модуль собирается отдельно (pnpm wasm). Если его нет, список пуст и сборка не падает.
const REVEAL = Object.values(import.meta.glob<RevealModule>('../reveal/reveal.js'))[0]

async function get(url: URL): Promise<string> {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${url.pathname}: ${r.status}`)
  return r.text()
}

const PREFIX: Record<KeyKind, string> = { full: 'uviewtest1', incoming: 'uivktest1' }

/**
 * keys: тестовые viewing key игрока. С ними расшифровка идёт по-настоящему, прямо в браузере.
 * Для этого нужен собранный модуль: pnpm wasm.
 * Негодный ключ бросает ошибку здесь, а не посреди суда.
 * Без ключей берётся сохранённая расшифровка: интерфейс обязан это написать, поле live для этого.
 */
export async function loadData(keys?: Record<KeyKind, string>): Promise<GameData & { live: boolean }> {
  const [steps, txids, ledger, cast, saved] = (
    await Promise.all([FILES.steps, FILES.txids, FILES.ledger, FILES.cast, FILES.saved].map(get))
  ).map((x) => JSON.parse(x))
  const bytes = new TextEncoder().encode(JSON.stringify([keys ? 'live' : 'recorded', steps, txids, ledger, cast, saved]))
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  const dataset = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
  const open: Record<KeyKind, Disclosure> = saved
  if (keys) {
    if (!REVEAL) throw new Error('модуль расшифровки не собран: pnpm wasm')
    const [reveal, raw] = await Promise.all([REVEAL(), get(RAW)])
    await reveal.default()
    for (const kind of ['full', 'incoming'] as const) {
      const key = keys[kind].trim()
      if (!key.startsWith(PREFIX[kind])) throw new Error(`ключ ${kind}: нужен ${PREFIX[kind]}…`)
      open[kind] = JSON.parse(reveal.disclose(key, raw))
      if (!open[kind].transparentAddresses.includes(cast.player_main.taddrs[0])) throw new Error(`ключ ${kind}: он не от кошелька игрока`)
    }
  }

  return {
    dataset, steps, txids, ledger, cast,
    live: !!keys,
    disclose: (kind) => open[kind],
  }
}
