// Загрузка данных в браузере. Пути через import.meta.url: сборщик сам положит файлы в dist.
import type { RevealModule } from '../core/types.ts'
import { DATASET_FILES, datasetPayload, parseDataJson, parseDataset, validateDisclosure } from '../game/dataset.ts'
import type { GameData, KeyKind } from '../game/engine.ts'

const FILES = {
  scenario: new URL('../../data/scenario.json', import.meta.url),
  txids: new URL('../../data/txids.json', import.meta.url),
  ledger: new URL('../../data/ledger.json', import.meta.url),
  cast: new URL('../../data/cast.json', import.meta.url),
  disclosures: new URL('../../data/disclosures.json', import.meta.url),
}
const RAW = new URL('../../data/raw.json', import.meta.url)
// Модуль собирается отдельно (pnpm wasm). Если его нет, список пуст и сборка не падает.
const REVEAL = Object.values(import.meta.glob<RevealModule>('../reveal/reveal.js'))[0]

async function get(url: URL, file: (typeof DATASET_FILES)[number] | 'raw'): Promise<string> {
  try {
    const r = await fetch(url)
    if (!r.ok) throw new Error()
    return await r.text()
  } catch {
    throw new Error(`${file}.json: не удалось загрузить данные`)
  }
}

const PREFIX: Record<KeyKind, string> = { full: 'uviewtest1', incoming: 'uivktest1' }

/**
 * keys: тестовые viewing key игрока. С ними расшифровка идёт по-настоящему, прямо в браузере.
 * Для этого нужен собранный модуль: pnpm wasm.
 * Негодный ключ бросает ошибку здесь, а не посреди суда.
 * Без ключей берётся сохранённая расшифровка: интерфейс обязан это написать, поле live для этого.
 */
export async function loadData(keys?: Record<KeyKind, string>): Promise<GameData & { live: boolean }> {
  const checked = parseDataset(await Promise.all(DATASET_FILES.map(async name => parseDataJson(await get(FILES[name], name), name))))
  const { saved, ...data } = checked
  const bytes = new TextEncoder().encode(datasetPayload(keys ? 'live' : 'recorded', checked))
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  const dataset = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
  const open = { ...saved }
  if (keys) {
    if (!REVEAL) throw new Error('модуль расшифровки не собран: pnpm wasm')
    const raw = await get(RAW, 'raw')
    let reveal: RevealModule
    try {
      reveal = await REVEAL()
      await reveal.default()
    } catch {
      throw new Error('Не удалось загрузить модуль расшифровки')
    }
    for (const kind of ['full', 'incoming'] as const) {
      const value = keys[kind]
      if (typeof value !== 'string' || !value.trim().startsWith(PREFIX[kind])) throw new Error(`ключ ${kind}: неверный формат`)
      let result: string
      try {
        result = reveal.disclose(value.trim(), raw)
      } catch {
        throw new Error(`Не удалось прочитать расшифровку ${kind}`)
      }
      open[kind] = validateDisclosure(parseDataJson(result, 'disclosures'), kind, data.ledger, data.cast)
    }
  }

  return {
    dataset, ...data,
    live: !!keys,
    disclose: (kind) => open[kind],
  }
}
