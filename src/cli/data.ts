// Загрузка данных в Node: для тестов и текстовой версии. В браузере то же самое делается через fetch.
import { existsSync, readFileSync } from 'node:fs'
import { disclose, initSync } from '../reveal/reveal.js'
import type { Disclosure } from '../core/types.ts'
import type { GameData, KeyKind } from '../game/engine.ts'

const root = new URL('../../', import.meta.url)
const text = (f: string) => readFileSync(new URL(f, root), 'utf8')
const json = (f: string) => JSON.parse(text(f))
const KEYS = { full: '../wallets/keys/player_main.ufvk', incoming: '../wallets/keys/player_main.uivk' }

/** live: расшифровываем ключом. recorded: ключа нет, берём сохранённую расшифровку. */
export const source: 'live' | 'recorded' = existsSync(new URL(KEYS.full, root)) ? 'live' : 'recorded'

export function loadData(): GameData {
  const open = new Map<KeyKind, Disclosure>()
  if (source === 'live') initSync({ module: readFileSync(new URL('src/reveal/reveal_bg.wasm', root)) })
  return {
    steps: json('data/scenario.json'),
    txids: json('data/txids.json'),
    ledger: json('data/ledger.json'),
    cast: json('data/cast.json'),
    disclose(kind) {
      if (!open.has(kind))
        open.set(kind, source === 'live' ? JSON.parse(disclose(text(KEYS[kind]), text('data/raw.json'))) : json('data/disclosures.json')[kind])
      return open.get(kind)!
    },
  }
}
