import type { PublicTx, Step } from './types.ts'
import type { TimedTx } from './graph.ts'

export type ShownStep = Extract<Step, { storyTime: string }>

/**
 * Шаги, которые уже случились в этом прохождении, по времени сюжета.
 * В сети заранее лежат все ветки, игра показывает только подходящие под факты.
 */
export function visibleSteps(steps: Step[], facts: ReadonlySet<string>): ShownStep[] {
  return steps
    .flatMap((s) => (!s.hidden && s.when.every((w) => facts.has(w)) ? [s] : []))
    .sort((a, b) => a.storyTime.localeCompare(b.storyTime))
}

export function withTxs(steps: ShownStep[], txids: Record<string, string>, ledger: PublicTx[]): TimedTx[] {
  const byId = new Map(ledger.map((t) => [t.txid, t]))
  return steps.map((s) => {
    const tx = byId.get(txids[s.id])
    if (!tx) throw new Error(`нет данных testnet для шага ${s.id}: нужен build.py run и export`)
    return { ...tx, at: Date.parse(s.storyTime) / 1000 }
  })
}
