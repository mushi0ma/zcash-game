import type { Graph, GraphNode, NodeId } from '../core/types.ts'

const esc = (value: string) => value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!)
const short = (value: string) => `${value.slice(0, 6)}…${value.slice(-4)}`
const taz = (value: number) => `${(value / 100_000_000).toFixed(3)} TAZ`

type Point = { x: number; y: number; w: number; h: number }

function nodeTitle(node: GraphNode, targetAddress: string, targetName: string, labels: { address: string; sealed: string; open: string; person?: (name: string) => string }) {
  if (node.kind === 'address') {
    if (node.address === targetAddress) return targetName
    return labels.address
  }
  if (node.kind === 'sealed') return node.opened ? labels.open : labels.sealed
  if (node.kind === 'wallet') return labels.open
  return labels.person?.(node.person) ?? node.person
}

function place(nodes: GraphNode[], targetAddress: string): { points: Map<NodeId, Point>; width: number; height: number } {
  const points = new Map<NodeId, Point>()
  const targetId = `addr:${targetAddress}`
  const target = nodes.find((node) => node.id === targetId)
  const rest = nodes.filter((node) => node.id !== targetId)
  const cardW = 184
  const cardH = 82
  const cellW = 190
  const cellH = 112
  const columns = 3
  const rows = Math.max(1, Math.ceil(rest.length / columns))
  if (target) points.set(target.id, { x: 20, y: 24 + (rows * cellH - cardH) / 2, w: cardW, h: cardH })
  rest.forEach((node, index) => {
    const col = index % columns
    const row = Math.floor(index / columns)
    points.set(node.id, { x: 280 + col * cellW, y: 24 + row * cellH, w: cardW, h: cardH })
  })
  const usedColumns = Math.min(columns, Math.max(1, rest.length))
  const width = Math.max(720, 280 + (usedColumns - 1) * cellW + cardW + 26)
  return { points, width, height: Math.max(220, rows * cellH + 48) }
}

export function renderGraph(
  graph: Graph,
  targetAddress: string,
  targetName: string,
  selectedNode: string | null,
  linkPicks: string[],
  labels: { address: string; sealed: string; open: string; payment: string; percent: string; person?: (name: string) => string },
  selectedPayment: string | null = null,
) {
  const { points, width, height } = place(graph.nodes, targetAddress)
  const edges = graph.payments.flatMap((payment, index) => {
    const from = points.get(payment.from)
    const to = points.get(payment.to)
    if (!from || !to) return []
    const forward = from.x + from.w / 2 < to.x + to.w / 2
    const x1 = forward ? from.x + from.w : from.x
    const y1 = from.y + from.h / 2
    const x2 = forward ? to.x : to.x + to.w
    const y2 = to.y + to.h / 2
    const bend = Math.max(38, Math.abs(x2 - x1) * .38) * (forward ? 1 : -1)
    return [`<g class="payment-evidence ${selectedPayment === payment.txid ? 'is-selected' : ''}" data-payment="${esc(payment.txid)}" tabindex="0" role="button" aria-label="${esc(labels.payment)} ${esc(taz(payment.value))}"><path class="edge edge-payment" d="M${x1} ${y1} C${x1 + bend} ${y1},${x2 - bend} ${y2},${x2} ${y2}" marker-end="url(#arrow)"/><text class="edge-label" x="${(x1 + x2) / 2}" y="${(y1 + y2) / 2 - 7 + (index % 3) * 15}">${esc(taz(payment.value))}</text></g>`]
  })
  const links = graph.links.flatMap((link) => {
    const a = points.get(link.a)
    const b = points.get(link.b)
    if (!a || !b) return []
    const x1 = a.x + a.w / 2
    const y1 = a.y + a.h / 2
    const x2 = b.x + b.w / 2
    const y2 = b.y + b.h / 2
    return [`<g class="link-evidence"><path class="edge edge-link" d="M${x1} ${y1} Q${(x1 + x2) / 2 + 24} ${(y1 + y2) / 2 - 28} ${x2} ${y2}"/><g class="confidence" transform="translate(${(x1 + x2) / 2},${(y1 + y2) / 2})"><rect x="-32" y="-16" width="64" height="32" rx="16"/><text y="6" text-anchor="middle">${Math.round(link.confidence * 100)}%</text></g></g>`]
  })

  const cards = graph.nodes.flatMap((node) => {
    const point = points.get(node.id)
    if (!point) return []
    const isTarget = node.kind === 'address' && node.address === targetAddress
    const isSelected = node.id === selectedNode
    const isPicked = linkPicks.includes(node.id)
    const title = nodeTitle(node, targetAddress, targetName, labels)
    const subtitle = node.kind === 'address'
      ? (node.shielded ? 'SHIELDED' : short(node.address))
      : node.kind === 'sealed' ? (node.opened ? labels.open : '????')
        : node.kind === 'wallet' ? labels.open : ''
    const classes = ['graph-node', node.kind, node.kind === 'address' && node.shielded ? 'shielded' : '', isTarget ? 'is-target' : '', isSelected ? 'is-selected' : '', isPicked ? 'is-picked' : ''].filter(Boolean).join(' ')
    const icon = node.kind === 'sealed'
      ? `<span class="node-mark sealed-mark">${node.opened ? '◉' : '????'}</span>`
      : node.kind === 'address' && node.shielded
        ? `<span class="node-mark">▣</span>`
        : `<span class="node-mark">${isTarget ? '◉' : '⌑'}</span>`
    return [`<g class="${classes}" data-node="${esc(node.id)}" tabindex="0" role="button" aria-label="${esc(title)}" transform="translate(${point.x},${point.y})"><rect class="node-card" width="${point.w}" height="${point.h}" rx="10"/><rect class="node-topline" x="1" y="1" width="${point.w - 2}" height="6" rx="3"/><foreignObject x="14" y="12" width="42" height="58"><div xmlns="http://www.w3.org/1999/xhtml" class="node-icon">${icon}</div></foreignObject><text class="node-title" x="66" y="35">${esc(title)}</text><text class="node-subtitle" x="66" y="60">${esc(subtitle)}</text></g>`]
  })

  return `<svg class="graph-svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid meet" role="group" aria-label="${esc(labels.payment)}">
    <defs><marker id="arrow" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto"><path d="M0 0 10 5 0 10z" fill="#75634c"/></marker></defs>
    <g class="graph-grid">${Array.from({ length: Math.floor(width / 34) }, (_, i) => `<circle cx="${i * 34 + 16}" cy="20" r="1.3"/>`).join('')}</g>
    <g class="graph-edges">${edges.join('')}${links.join('')}</g>
    <g class="graph-cards">${cards.join('')}</g>
  </svg>`
}
