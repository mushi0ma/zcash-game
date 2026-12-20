export type Page = 'closed' | 'notes' | 'first' | 'second'
export type ReadingEvent = 'notes' | 'epilogue' | 'next' | 'back' | 'close' | 'redraw'

/** The reader owns no game actions. Replacing its scene invalidates both pages. */
export function turnPage(current: Page, event: ReadingEvent, ended: boolean): Page {
  if (event === 'close' || event === 'redraw') return 'closed'
  switch (current) {
    case 'closed':
      if (event === 'notes') return 'notes'
      if (event === 'epilogue' && ended) return 'first'
      return current
    case 'notes': return current
    case 'first': return event === 'next' ? 'second' : current
    case 'second':
      if (event === 'back') return 'first'
      return event === 'next' ? 'closed' : current
  }
}
