import type { Action, BoardTx, SceneView } from '../../game/engine.ts'

type Hunt = NonNullable<SceneView['hunt']>
type Link = Extract<Action, { type: 'link' }>
type Open = Extract<Action, { type: 'open' }>

// Оставляем исходные версии на листе даже после исключения адреса из формы письма.
export function candidates(hunt: Hunt): string[] {
  const original = hunt.txs.filter(tx => tx.from.includes(hunt.opened[0]))
  return [...new Set(original.flatMap(tx => tx.to.map(out => out.address)))]
}

function confirmed(hunt: Hunt, a: string, b: string) {
  return hunt.linked.some(([x, y]) => (x === a && y === b) || (x === b && y === a))
}

function evidence(hunt: Hunt, address: string): BoardTx[] {
  // Обход в ширину от исходного адреса. Нужны и сама операция, и принятая игроком связь.
  const paths = new Map<string, BoardTx[]>([[hunt.opened[0], []]])
  for (const [from, path] of paths) {
    if (from === address) return path
    for (const tx of hunt.txs) {
      if (!tx.from.includes(from)) continue
      for (const next of tx.from) {
        if (!paths.has(next) && confirmed(hunt, from, next)) paths.set(next, [...path, tx])
      }
    }
  }
  return []
}

export function theory(hunt: Hunt, address: string) {
  const payments = hunt.txs.filter(tx => tx.to.some(out => out.address === address))
  const initial = payments.filter(tx => tx.from.includes(hunt.opened[0]))
  if (!initial.length) return null
  const chain = evidence(hunt, address)
  // Опровержение одной версии ещё не доказывает другую.
  const kind: 'hypothesis' | 'excluded' | 'supported' = chain.length ? 'excluded'
    : hunt.pattern?.as === address ? 'supported' : 'hypothesis'
  return { kind, address, initial, payments, chain }
}

export function inspectPayment(hunt: Hunt, txid: string) {
  const payment = hunt.txs.find(tx => tx.txid === txid)
  if (!payment) return null
  const [a, b] = payment.from
  const link: Link | null = payment.from.length === 2 && !confirmed(hunt, a, b)
    ? { type: 'link', a, b } : null
  const participants = new Set([...payment.from, ...payment.to.map(out => out.address)])
  const open: Open[] = [...participants].filter(address => !hunt.opened.includes(address))
    .map(address => ({ type: 'open', address }))
  return { payment, link, open }
}
