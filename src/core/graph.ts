import type { CaseFile, Graph, GraphNode, Link, NodeId, PublicTx, Rule, Zat } from './types.ts'

// Веса это правила игры, а не реальная криминалистическая статистика.
export const KEY_OWNER = 'Ключ передал сам владелец'

export const RULES = {
  /** Что кошелёк, открытый ключом, принадлежит именно этому человеку. */
  keyOwner: 0.95,
  /** Адреса тратили вместе в одной транзакции: нужны ключи от обоих. */
  commonInput: 0.95,
  /** Спрятал и вывел почти ту же сумму. */
  amountExact: 0.8,
  amountClose: 0.5,
  /** Разница, которую объясняют комиссии. */
  exactDiff: 50_000 as Zat,
  closeShare: 0.02,
  /** Чем больше прошло времени, тем слабее совпадение. */
  decay: [
    { days: 1, k: 1 },
    { days: 7, k: 0.7 },
    { days: Infinity, k: 0.4 },
  ],
}

export const personId = (p: string): NodeId => `person:${p}`
export const addrId = (a: string): NodeId => `addr:${a}`
export const walletId = (p: string): NodeId => `wallet:${p}`
export const sealedId = (txid: string): NodeId => `tx:${txid}`

/** Транзакция вместе со временем по сюжету (секунды). */
export type TimedTx = PublicTx & { at: number }

export function buildGraph(txs: TimedTx[], file: CaseFile): Graph {
  const nodes = new Map<NodeId, GraphNode>()
  const payments: Graph['payments'] = []
  const raw = new Map<string, Link>()

  const byId = (id: NodeId) => (id.startsWith('person:') ? add({ id, kind: 'person', person: id.slice(7) }) : addr(id.slice(5)))
  const addr = (a: string) => add({ id: addrId(a), kind: 'address', address: a, shielded: a.startsWith('u') })
  function add(n: GraphNode): NodeId {
    if (!nodes.has(n.id)) nodes.set(n.id, n)
    return n.id
  }
  function link(a: NodeId, b: NodeId, rule: Rule, weight: number, text: string) {
    if (a === b) return
    const [x, y] = a < b ? [a, b] : [b, a]
    const key = `${x}|${y}`
    const l = raw.get(key) ?? { kind: 'link', a: x, b: y, confidence: 0, reasons: [] }
    l.reasons.push({ rule, weight, text })
    raw.set(key, l)
  }

  // Публичные факты
  for (const tx of txs) {
    const inputs = [...new Set(tx.vin.flatMap((i) => i.address ?? []))]
    for (const other of inputs.slice(1))
      link(addr(inputs[0]), addr(other), 'common-input', RULES.commonInput, 'Потрачены вместе в одной транзакции')

    // Выход на адрес, с которого платили, это сдача.
    const outs = tx.vout.filter((o) => o.address && !inputs.includes(o.address))
    if (!tx.shielded.length) {
      // При нескольких входах нельзя сказать, чья именно монета ушла, поэтому платит первый:
      // остальные уже связаны с ним правилом common-input.
      if (inputs.length)
        for (const o of outs)
          payments.push({ kind: 'payment', from: addr(inputs[0]), to: addr(o.address!), txid: tx.txid, value: o.value, source: 'public' })
      continue
    }
    const seal = add({ id: sealedId(tx.txid), kind: 'sealed', txid: tx.txid, opened: false })
    if (inputs.length)
      payments.push({ kind: 'payment', from: addr(inputs[0]), to: seal, txid: tx.txid, value: hiddenIn(tx), source: 'public' })
    for (const o of outs)
      payments.push({ kind: 'payment', from: seal, to: addr(o.address!), txid: tx.txid, value: o.value, source: 'public' })
  }

  // Вход в пул и похожий выход из него
  const shields = txs.filter((t) => t.vin.length && hiddenIn(t) > 0)
  for (const out of txs.filter((t) => !t.vin.length && t.vout.length && t.shielded.length)) {
    const value = out.vout.reduce((s, o) => s + o.value, 0)
    const hits = shields.flatMap((s) => {
      const diff = hiddenIn(s) - value
      if (s.at > out.at || diff < 0) return []
      const base = diff <= RULES.exactDiff ? RULES.amountExact : diff <= hiddenIn(s) * RULES.closeShare ? RULES.amountClose : 0
      const days = (out.at - s.at) / 86_400
      return base ? [{ s, weight: base * RULES.decay.find((d) => days <= d.days)!.k }] : []
    })
    // Если подходят несколько входов, уверенность делится между ними.
    for (const { s, weight } of hits)
      link(sealedId(s.txid), sealedId(out.txid), 'amount-match', weight / hits.length, 'Спрятано и выведено почти одинаково')
  }

  // Знания извне блокчейна
  for (const c of file.claims) link(byId(c.a), byId(c.b), 'claim', c.weight, c.source)

  // Viewing key
  const onChain = new Set(txs.flatMap((t) => [...t.vin, ...t.vout].map((x) => x.address)))
  const shown = new Map(txs.map((t) => [t.txid, t]))
  for (const { person: who, disclosure } of file.keys) {
    const me = add({ id: walletId(who), kind: 'wallet', person: who })
    // Ключ доказывает, что лежит в кошельке. Чей это кошелёк, известно со слов того, кто ключ передал.
    link(byId(personId(who)), me, 'claim', RULES.keyOwner, KEY_OWNER)
    for (const a of disclosure.transparentAddresses)
      if (onChain.has(a)) link(me, addr(a), 'viewing-key', 1, 'Адрес выведен из viewing key')
    for (const { txid, notes } of disclosure.txs) {
      if (!notes.length || !shown.has(txid)) continue
      const seal = add({ id: sealedId(txid), kind: 'sealed', txid, opened: true })
      const node = nodes.get(seal)!
      if (node.kind === 'sealed') node.opened = true
      link(me, seal, 'viewing-key', 1, 'Операция расшифрована ключом')
      for (const n of notes) {
        const memo = n.memo ? { memo: n.memo } : {}
        if (n.direction === 'incoming')
          payments.push({ kind: 'payment', from: seal, to: me, txid, value: n.value, source: 'key', ...memo })
        if (n.direction === 'outgoing' && n.recipient)
          payments.push({ kind: 'payment', from: seal, to: addr(n.recipient), txid, value: n.value, source: 'key', ...memo })
      }
    }
  }

  // Опровержения и итоговая уверенность
  for (const r of file.refutations) {
    const l = raw.get(r.a < r.b ? `${r.a}|${r.b}` : `${r.b}|${r.a}`)
    for (const x of l?.reasons ?? [])
      if (x.text === r.against) Object.assign(x, { weight: x.weight * (1 - r.weight), disputed: true })
  }
  for (const l of raw.values()) l.confidence = combine(l.reasons)

  return { nodes: [...nodes.values()], payments, links: [...raw.values()] }
}

/** Сколько вошло в закрытые пулы. Публичная величина. */
export function hiddenIn(tx: PublicTx): Zat {
  return Math.max(0, -tx.shielded.reduce((s, b) => s + b.valueBalance, 0))
}

/** Независимые подтверждения усиливают друг друга. */
export const combine = (reasons: { weight: number }[]): number => 1 - reasons.reduce((miss, r) => miss * (1 - r.weight), 1)

/**
 * Самая убедительная цепочка «деньги from дошли до to». По платежу можно идти только вперёд,
 * иначе два клиента одного магазина оказались бы связаны. Платёж это факт (множитель 1),
 * вывод умножает уверенность на свою. Возвращает 0, если цепочки нет.
 * Человек может быть только началом или концом: «у него есть счёт на бирже» не доказывает,
 * что туда пришли именно эти деньги. Доказать это может открытый кошелёк.
 */
export function trace(g: Graph, from: NodeId, to: NodeId): { confidence: number; path: NodeId[] } {
  const next = new Map<NodeId, [NodeId, number][]>()
  const edge = (a: NodeId, b: NodeId, w: number) => next.set(a, [...(next.get(a) ?? []), [b, w]])
  for (const p of g.payments) edge(p.from, p.to, 1)
  for (const l of g.links) {
    edge(l.a, l.b, l.confidence)
    edge(l.b, l.a, l.confidence)
  }

  const best = new Map<NodeId, number>([[from, 1]])
  const prev = new Map<NodeId, NodeId>()
  const open = new Set([from])
  while (open.size) {
    const cur = [...open].reduce((a, b) => (best.get(b)! > best.get(a)! ? b : a))
    open.delete(cur)
    if (cur === to) break
    if (cur !== from && cur.startsWith('person:')) continue
    for (const [n, w] of next.get(cur) ?? []) {
      const c = best.get(cur)! * w
      if (c > (best.get(n) ?? 0)) {
        best.set(n, c)
        prev.set(n, cur)
        open.add(n)
      }
    }
  }
  const confidence = best.get(to) ?? 0
  if (!confidence) return { confidence: 0, path: [] }
  const path = [to]
  while (path[0] !== from) path.unshift(prev.get(path[0])!)
  return { confidence, path }
}

/** Адреса одного владельца: всё, что связано с этим адресом общими входами. */
export function cluster(g: Graph, address: string): Set<NodeId> {
  const out = new Set([addrId(address)])
  for (let grown = true; grown; ) {
    grown = false
    for (const l of g.links) {
      if (!l.reasons.some((r) => r.rule === 'common-input') || out.has(l.a) === out.has(l.b)) continue
      out.add(l.a).add(l.b)
      grown = true
    }
  }
  return out
}

export interface Payee {
  address: string
  count: number
  total: Zat
  /** Это адрес самого владельца: он переложил деньги, а не заплатил. */
  own: boolean
}

/** Кому владелец адреса платил открыто, от самых частых к редким. */
export function payees(g: Graph, address: string): Payee[] {
  const mine = cluster(g, address)
  const out = new Map<NodeId, Payee>()
  for (const p of g.payments) {
    if (!mine.has(p.from) || !p.to.startsWith('addr:')) continue
    const e = out.get(p.to) ?? { address: p.to.slice(5), count: 0, total: 0, own: mine.has(p.to) }
    out.set(p.to, { ...e, count: e.count + 1, total: e.total + p.value })
  }
  return [...out.values()].sort((a, b) => b.count - a.count || b.total - a.total)
}
