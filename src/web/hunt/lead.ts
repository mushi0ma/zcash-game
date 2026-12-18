import type { SceneView } from '../../game/engine.ts'

type Hunt = NonNullable<SceneView['hunt']>

/** Один следующий шаг, который можно обосновать уже видимыми операциями. */
export function leadFor(hunt: Hunt) {
  if (hunt.pattern) return { type: 'pattern', pattern: hunt.pattern } as const
  const payment = hunt.txs.find(t => t.from.length === 2 &&
    !hunt.linked.some(pair => pair.includes(t.from[0]) && pair.includes(t.from[1])))
  if (payment) return { type: 'link', payment } as const
  const address = hunt.linked.flat().find(a => !hunt.opened.includes(a))
  if (address) return { type: 'open', address } as const
  return null
}
