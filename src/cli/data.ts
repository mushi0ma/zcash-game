// Загрузка данных в Node: для тестов и текстовой версии. В браузере то же самое делается через fetch.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Disclosure, RevealModule } from '../core/types.ts'
import { DATASET_FILES, datasetPayload, parseDataJson, parseDataset, validateDisclosure } from '../game/dataset.ts'
import type { GameData, KeyKind } from '../game/engine.ts'

const root = new URL('../../', import.meta.url)
function text(file: (typeof DATASET_FILES)[number] | 'raw'): string {
  try {
    return readFileSync(new URL(`data/${file}.json`, root), 'utf8')
  } catch {
    throw new Error(`${file}.json: не удалось прочитать данные`)
  }
}
// Та же папка, что у tools/world/zec.py.
const wallets = process.env.WALLETS_DIR ?? fileURLToPath(new URL('../wallets', root))
const KEYS: Record<KeyKind, string> = {
  full: join(wallets, 'keys/player_main.ufvk'),
  incoming: join(wallets, 'keys/player_main.uivk'),
}

/** null, пока модуль не собран (pnpm wasm). */
export const reveal = await loadReveal()

async function loadReveal(): Promise<RevealModule | null> {
  const wasm = new URL('src/reveal/reveal_bg.wasm', root)
  if (!existsSync(wasm)) return null
  try {
    const module: RevealModule = await import(new URL('src/reveal/reveal.js', root).href)
    module.initSync({ module: readFileSync(wasm) })
    return module
  } catch {
    throw new Error('Не удалось загрузить модуль расшифровки')
  }
}

const live = Object.values(KEYS).every((f) => existsSync(f)) ? reveal : null
/** live: расшифровываем ключом. recorded: нет ключа или модуля, берём сохранённую расшифровку. */
export const source: 'live' | 'recorded' = live ? 'live' : 'recorded'

export function loadData(): GameData {
  const open = new Map<KeyKind, Disclosure>()
  const checked = parseDataset(DATASET_FILES.map(name => parseDataJson(text(name), name)))
  const { saved, ...data } = checked
  const dataset = createHash('sha256').update(datasetPayload(source, checked)).digest('hex')
  return {
    dataset, ...data,
    disclose(kind) {
      if (!live) return saved[kind]
      const cached = open.get(kind)
      if (cached) return cached
      let result: string
      try {
        result = live.disclose(readFileSync(KEYS[kind], 'utf8'), text('raw'))
      } catch {
        throw new Error(`Не удалось прочитать расшифровку ${kind}`)
      }
      const disclosure = validateDisclosure(parseDataJson(result, 'disclosures'), kind, data.ledger, data.cast)
      open.set(kind, disclosure)
      return disclosure
    },
  }
}
