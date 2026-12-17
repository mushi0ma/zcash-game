import type { SceneView } from '../game/engine.ts'

const svg = (tag: 'svg' | 'use' | 'path') => document.createElementNS('http://www.w3.org/2000/svg', tag)

export function drawDiagram(root: HTMLElement, view: SceneView, path: [string, string][], inspect: (id: string) => void) {
  root.replaceChildren()
  if (view.preview) {
    for (const op of view.preview.operations) {
      const block = document.createElement('div')
      const lock = svg('svg')
      const use = svg('use')
      use.setAttribute('href', '#lock')
      lock.setAttribute('aria-hidden', 'true')
      lock.append(use)
      const id = document.createElement('code')
      id.textContent = op.id
      block.className = 'operation'
      block.append(lock, id, 'Закрыто')
      root.append(block)
    }
    return
  }

  const { nodes, payments, links } = view.graph
  const marked = new Set(path.flat())
  const edges = svg('svg')
  edges.setAttribute('aria-hidden', 'true')
  edges.classList.add('edges')
  edges.setAttribute('viewBox', '0 0 600 300')
  edges.setAttribute('preserveAspectRatio', 'none')
  root.append(edges)
  const columns = Math.max(1, Math.ceil(Math.sqrt(nodes.length * (nodes.length <= 4 ? 1 : 1.65))))
  const rows = Math.ceil(nodes.length / columns)
  const positions = new Map<string, { x: number; y: number }>()
  for (const [i, node] of nodes.entries()) {
    const row = Math.floor(i / columns)
    const count = Math.min(columns, nodes.length - row * columns)
    const x = (i % columns + 0.5) * 600 / count
    const y = (row + 0.5) * 300 / rows
    positions.set(node.id, { x, y })
    const choice = document.createElement('button')
    choice.className = 'vertex ' + node.kind
    choice.classList.toggle('marked', marked.has(node.id))
    choice.style.left = x / 6 + '%'
    choice.style.top = y / 3 + '%'
    const kind = node.kind === 'sealed' ? node.opened ? 'Раскрыто' : 'Закрыто' : { address: 'Адрес', wallet: 'Счёт', person: 'Лицо' }[node.kind]
    const label = node.kind === 'address' ? view.hunt?.labels.addresses[node.address] : undefined
    choice.title = (label ? label + ' · ' : '') + kind + ' · ' + node.id
    choice.setAttribute('aria-label', 'Показать в графе · ' + choice.title)
    choice.textContent = label ?? String(i + 1).padStart(2, '0')
    if (nodes.length < 8) {
      const caption = document.createElement('span')
      caption.textContent = kind + ' · ' + node.id.slice(-5)
      choice.append(caption)
    }
    choice.onclick = () => inspect(node.id)
    root.append(choice)
  }
  const repeats = new Map<string, number>()
  const edge = (from: string, to: string, inference: boolean) => {
    const a = positions.get(from)
    const b = positions.get(to)
    if (!a || !b) return
    const pair = JSON.stringify([from, to].sort())
    const index = repeats.get(pair) ?? 0
    repeats.set(pair, index + 1)
    const stroke = svg('path')
    const bend = (1 + Math.floor(index / 2)) * (index % 2 ? -1 : 1)
    const x = (a.x + b.x) / 2 + (a.x === b.x ? 36 * bend : 0)
    const y = (a.y + b.y) / 2 + (a.y < 150 ? 1 : -1) * (a.x === b.x ? 0 : 40 * bend)
    stroke.setAttribute('d', 'M' + a.x + ' ' + a.y + ' Q' + x + ' ' + y + ' ' + b.x + ' ' + b.y)
    stroke.setAttribute('vector-effect', 'non-scaling-stroke')
    if (inference) stroke.classList.add('inference')
    if (path.some(([a, b]) => (a === from && b === to) || (inference && a === to && b === from))) stroke.classList.add('marked')
    edges.append(stroke)
  }
  for (const p of payments) edge(p.from, p.to, false)
  for (const l of links) edge(l.a, l.b, true)
}
