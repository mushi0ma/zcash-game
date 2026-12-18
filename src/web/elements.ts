export function node<K extends keyof HTMLElementTagNameMap>(tag: K, css: string, ...items: (string | Node)[]) {
  const el = document.createElement(tag)
  el.className = css
  el.append(...items)
  return el
}

export function icon(id: string) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const use = document.createElementNS(svg.namespaceURI, 'use')
  use.setAttribute('href', '#' + id)
  svg.append(use)
  svg.setAttribute('aria-hidden', 'true')
  return svg
}
