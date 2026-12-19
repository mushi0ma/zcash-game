import type { Graph, NodeId } from '../core/types.ts'
import { DECISIONS, ENDINGS } from './content.ts'
import type { Hunt, View } from './engine.ts'

type Pair = [NodeId, NodeId]
export type SceneView = ReturnType<typeof projectScene>

/** Пара отсортирована по id. Направление дают только публичные платежи по этим двум операциям. */
function publicAmounts(graph: Graph, pair: Pair) {
  const deposits = graph.payments.filter(p => p.source === 'public' && pair.includes(p.to))
  if (deposits.length !== 1) return null
  const [deposit] = deposits
  const outputs = graph.payments.filter(p => p.source === 'public' && p.from !== deposit.to && pair.includes(p.from))
  if (!outputs.length) return null
  return { deposit: deposit.value, withdrawal: outputs.reduce((sum, p) => sum + p.value, 0) }
}

/** Порядок обнаружения восстанавливается из открытых адресов даже после вставки более раннего платежа. */
function huntLabels(hunt: Hunt) {
  const addresses = new Map<string, string>()
  const transactions = new Map<string, string>()
  for (const opened of hunt.opened) {
    if (!addresses.has(opened)) addresses.set(opened, 'A' + (addresses.size + 1))
    for (const tx of hunt.txs) {
      if (transactions.has(tx.txid)) continue
      const participants = [...tx.from, ...tx.to.map(o => o.address)]
      if (!participants.includes(opened)) continue
      transactions.set(tx.txid, 'T' + (transactions.size + 1))
      for (const address of participants) {
        if (!addresses.has(address)) addresses.set(address, 'A' + (addresses.size + 1))
      }
    }
  }
  return { addresses: Object.fromEntries(addresses), transactions: Object.fromEntries(transactions) }
}

/** Один снимок для отрисовки. Индексы улик действуют только в ревизии исходного View. */
export function projectScene(view: View, reveal = false) {
  const opened = reveal ? view.revealed : null
  const graph = opened ?? view.graph
  const nodes = new Set(graph.nodes.map(node => node.id))
  // Сведения биржи могут стать концом нового перевода. Их номера уже заняты в первом кадре AQYL.
  const addresses = new Set(graph.nodes.filter(n => n.kind === 'address').map(n => n.id))
  const ordered = new Set([...view.caseAddresses.filter(id => addresses.has(id)), ...addresses])
  const addressNumbers = Object.fromEntries([...ordered].map((id, i) => [id, i + 1]))
  const linked = (a: NodeId, b: NodeId) => graph.links.some(l =>
    (l.a === a && l.b === b) || (l.a === b && l.b === a))

  function edges(path: NodeId[]): Pair[] {
    const result: Pair[] = []
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i]
      if (!nodes.has(a) || !nodes.has(b)) continue
      if (linked(a, b) || graph.payments.some(p => p.from === a && p.to === b)) result.push([a, b])
    }
    return result
  }

  const disputes = view.disputes.map(({ a, b, kind, text }, index) => {
    const pair: Pair | null = nodes.has(a) && nodes.has(b) && linked(a, b) ? [a, b] : null
    const amounts = kind === 'amount' && pair ? publicAmounts(graph, pair) : null
    return { index, kind, text, pair, amounts }
  })
  const verdict = view.verdict && {
    ...view.verdict,
    charges: view.verdict.charges.map(({ path, ...charge }) => ({ ...charge, edges: edges(path) })),
  }
  const endingText = view.phase === 'end' && verdict ? ENDINGS[verdict.ending] : null
  const lessons = view.lessons.map(lesson => ({
    ...lesson,
    decisions: lesson.decisions.map(({ id, chosen }) => {
      const options: Record<string, string> = DECISIONS[id].options
      return { id, chosen, label: options[chosen] }
    }),
  }))
  const mode: 'public' | 'revealed' = opened ? 'revealed' : 'public'
  return structuredClone({
    phase: view.phase, delegated: view.delegated, pact: view.pact, observer: view.observer, preview: view.preview,
    mode, canReveal: Boolean(view.revealed), graph, addressNumbers,
    target: view.target, decision: view.decision, account: view.account, destination: view.destination,
    hunt: view.hunt && { ...view.hunt, labels: huntLabels(view.hunt) },
    canContinue: view.canContinue, trust: view.trust, time: view.time, progress: view.progress,
    disputes, access: view.access, challenged: view.challenged, verdict, endingText,
    yearsWithoutDispute: view.yearsWithoutDispute, lessons,
  })
}
