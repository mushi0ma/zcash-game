import type { NodeId } from '../core/types.ts'
import type { View } from './engine.ts'

type Pair = [NodeId, NodeId]
export type SceneView = ReturnType<typeof projectScene>

/** Один снимок для отрисовки. Индексы улик действуют только в ревизии исходного View. */
export function projectScene(view: View, reveal = false) {
  const opened = reveal ? view.revealed : null
  const graph = opened ?? view.graph
  const nodes = new Set(graph.nodes.map(node => node.id))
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

  const disputes = view.disputes.map(({ a, b, text }, index) => {
    const pair: Pair | null = nodes.has(a) && nodes.has(b) && linked(a, b) ? [a, b] : null
    return { index, text, pair }
  })
  const verdict = view.verdict && {
    ...view.verdict,
    charges: view.verdict.charges.map(({ path, ...charge }) => ({ ...charge, edges: edges(path) })),
  }
  const mode: 'public' | 'revealed' = opened ? 'revealed' : 'public'
  return structuredClone({
    phase: view.phase, observer: view.observer, preview: view.preview,
    mode, canReveal: Boolean(view.revealed), graph,
    target: view.target, hunt: view.hunt, decision: view.decision, account: view.account,
    canContinue: view.canContinue, trust: view.trust, time: view.time, progress: view.progress,
    disputes, verdict, lessons: view.lessons,
  })
}
