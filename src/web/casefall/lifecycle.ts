export const PRINT_AT = 4.68
export const SEAL_AT = 5.35

const miniatures = { underline: 2.6, ink: 2.9, glass: 3 }
type Shot = number | keyof typeof miniatures
type Phase = 'loading' | 'playing' | 'done'
type Frame = 'sheets' | 'printed' | 'seal' | 'mini' | 'done'

export function verdictFrame(years: number, seconds: number) {
  return {
    term: seconds >= PRINT_AT ? years : null,
    stamped: years > 0 && seconds >= SEAL_AT,
  }
}

// Один экземпляр принадлежит одному переходу. Поздняя загрузка не возобновляет закрытый показ.
export function createPlayback(shot: Shot, entry: 'action' | 'restore' | 'reduced') {
  let phase: Phase = entry === 'action' ? 'loading' : 'done'
  const duration = typeof shot === 'number' ? 6.9 : miniatures[shot]

  return {
    get phase(): Phase { return phase },
    start() {
      if (phase !== 'loading') return false
      phase = 'playing'
      return true
    },
    frame(seconds: number): Frame {
      if (phase !== 'playing' || seconds >= duration) return 'done'
      if (typeof shot !== 'number') return 'mini'
      const { term, stamped } = verdictFrame(shot, seconds)
      if (stamped) return 'seal'
      return term === null ? 'sheets' : 'printed'
    },
    finish() {
      if (phase === 'done') return false
      phase = 'done'
      return true
    },
  }
}
