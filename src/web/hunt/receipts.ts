import type { SceneView } from '../../game/engine.ts'

type Hunt = NonNullable<SceneView['hunt']>
export type ReceiptState = Readonly<{
  kind: 'empty' | 'single' | 'mismatch' | 'pair' | 'miss' | 'solved'
  picks: readonly string[]
}>

/** Черновик сверки в пределах одной открытой доски. Дата не участвует в сравнении. */
export function receipts(hunt: Hunt) {
  const outputs = new Map(hunt.txs.map(tx => [tx.txid, tx.to]))
  const pattern = hunt.pattern

  function classify(picks: string[]): ReceiptState['kind'] {
    if (picks.length === 0) return 'empty'
    if (picks.length === 1) return 'single'
    const [a, b] = picks
    const same = outputs.get(a)?.some(out =>
      outputs.get(b)?.some(other => out.address === other.address && out.value === other.value))
    if (!same) return 'mismatch'
    if (picks.length === 2) return 'pair'
    return pattern && picks.every(id => pattern.txids.includes(id) &&
      outputs.get(id)?.some(out => out.address === pattern.as && out.value === pattern.amount))
      ? 'solved' : 'miss'
  }

  function snapshot(picks: string[]): ReceiptState {
    return Object.freeze({ kind: classify(picks), picks: Object.freeze(picks) })
  }

  let state = snapshot([])
  return {
    get state() { return state },
    reset() { state = snapshot([]) },
    pick(txid: string) {
      if (!outputs.has(txid)) return
      const { picks, kind } = state
      if (picks.includes(txid)) state = snapshot(picks.filter(id => id !== txid))
      else if (kind === 'mismatch') state = snapshot([picks[1], txid])
      else state = snapshot([...picks.slice(0, 2), txid])
    },
  }
}
