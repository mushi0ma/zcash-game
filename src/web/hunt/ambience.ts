// Три глубины снега за оконной рамой. Копия на один период выше замыкает движение.
function fillWindow(snow: SVGGElement) {
  for (const depth of [.15, .5, .85]) {
    const layer = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    const flakes = Array.from({ length: 64 }, () => {
      const x = Math.round(Math.random() * 1260)
      const y = Math.round(Math.random() * 700)
      return `M${x} ${y}l.4 1 M${x - 154} ${y - 700}l.4 1`
    })
    layer.setAttribute('d', flakes.join(' '))
    layer.setAttribute('stroke', '#d6edff')
    layer.setAttribute('stroke-width', String(1 + depth * 2.3))
    layer.setAttribute('opacity', String(.15 + depth * .16))
    layer.style.setProperty('--period', 700 / (13 + depth * 28) + 's')
    snow.append(layer)
  }
}

/** Декорации двигаются независимо от интерфейса и хода партии. */
export function setupAmbience() {
  const world = document.querySelector<HTMLElement>('.world')
  const snow = document.querySelector<SVGGElement>('#snow')
  if (!world || !snow || snow.childElementCount) return
  fillWindow(snow)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  function center() {
    world?.style.removeProperty('--dx')
    world?.style.removeProperty('--dy')
  }
  function sync() {
    document.body.classList.toggle('paused', document.hidden)
    if (document.hidden || reduced.matches || document.body.classList.contains('still')) center()
  }
  window.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch' || document.hidden || reduced.matches || document.body.classList.contains('still')) return
    const travel = Math.min(7, world.clientWidth * .008, world.clientHeight * .014)
    world.style.setProperty('--dx', (1 - 2 * event.clientX / innerWidth) * travel + 'px')
    world.style.setProperty('--dy', (1 - 2 * event.clientY / innerHeight) * travel * .55 + 'px')
  }, { passive: true })
  document.documentElement.addEventListener('pointerleave', center)
  document.addEventListener('visibilitychange', sync)
  reduced.addEventListener('change', sync)
  sync()
}
