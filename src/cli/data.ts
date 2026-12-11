// Загрузка данных в Node: для тестов и текстовой версии. В браузере то же самое делается через fetch.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Disclosure, RevealModule } from '../core/types.ts'
import type { GameData, KeyKind } from '../game/engine.ts'

const root = new URL('../../', import.meta.url)
const text = (f: string) => readFileSync(new URL(f, root), 'utf8')
const json = (f: string) => JSON.parse(text(f))
// Та же папка, что у tools/world/zec.py.
const wallets = process.env.WALLETS_DIR ?? fileURLToPath(new URL('../wallets', root))
const KEYS: Record<KeyKind, string> = {
  full: join(wallets, 'keys/player_main.ufvk'),
  incoming: join(wallets, 'keys/player_main.uivk'),
}

/** null, пока модуль не собран (pnpm wasm). */
export const reveal: RevealModule | null = existsSync(new URL('src/reveal/reveal_bg.wasm', root))
  ? await import(new URL('src/reveal/reveal.js', root).href)
  : null
reveal?.initSync({ module: readFileSync(new URL('src/reveal/reveal_bg.wasm', root)) })

const live = Object.values(KEYS).every((f) => existsSync(f)) ? reveal : null
/** live: расшифровываем ключом. recorded: нет ключа или модуля, берём сохранённую расшифровку. */
export const source: 'live' | 'recorded' = live ? 'live' : 'recorded'

export function loadData(): GameData {
  const open = new Map<KeyKind, Disclosure>()
  return {
    steps: json('data/scenario.json'),
    txids: json('data/txids.json'),
    ledger: json('data/ledger.json'),
    cast: json('data/cast.json'),
    disclose(kind) {
      if (!open.has(kind))
        open.set(kind, live ? JSON.parse(live.disclose(readFileSync(KEYS[kind], 'utf8'), text('data/raw.json'))) : json('data/disclosures.json')[kind])
      return open.get(kind)!
    },
  }
}
