/** One display clock for the whole shot. A slow frame never queues the missed frames. */
export function frames(clock: AnimationFrameProvider, now: number, paint: (seconds: number) => void, signal: AbortSignal) {
  function draw(timestamp: number) {
    if (signal.aborted) return
    paint(Math.max(0, timestamp - now) / 1000)
    if (!signal.aborted) pending = clock.requestAnimationFrame(draw)
  }
  let pending = clock.requestAnimationFrame(draw)
  signal.addEventListener('abort', () => clock.cancelAnimationFrame(pending), { once: true })
}
