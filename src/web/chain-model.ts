// Fictional slips for the practice file. There is no private side to the shielded slip.
type Transfer = { time: string; from: string; to: string; milliTAZ: number }
export const start: Transfer = { time: '21:08', from: 'R', to: 'K', milliTAZ: 12 }
export const slips: readonly (Transfer | { time: string })[] = [
  { time: '21:09', from: 'N', to: 'P', milliTAZ: 12 },
  { time: '21:11', from: 'K', to: 'M', milliTAZ: 11 },
  { time: '21:14' },
  { time: '21:17', from: 'M', to: 'T', milliTAZ: 10 },
]

export type Layout = readonly (number | null)[]
export const empty: Layout = [null, null, null, null]

export function place(layout: Layout, slot: number, slip: number): Layout {
  return layout.map((old, i) => i === slot ? slip : old === slip ? layout[slot] : old)
}

// The first unsupported inference is where the player can resume their investigation.
export function review(layout: Layout) {
  let previous = start
  for (const [slot, index] of layout.entries()) {
    if (index === null) return { slot, reason: 'missing' } as const
    const slip = slips[index]
    if (!('from' in slip)) {
      if (slot !== 3) return { slot, reason: 'hidden' } as const
    } else if (slot < 2) {
      if (slip.from !== previous.to || slip.time <= previous.time) {
        return { slot, reason: slip.milliTAZ === start.milliTAZ ? 'coincidence' : 'gap', address: previous.to } as const
      }
      previous = slip
    } else if (slot === 2) {
      if (slip.milliTAZ !== start.milliTAZ) return { slot, reason: 'amount' } as const
    } else return { slot, reason: 'visible' } as const
  }
  return null
}
