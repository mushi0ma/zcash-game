export type Topic = 'witness' | 'trail'

// Keep progress and indices for this defense frame, never text from a particular disclosure.
export type Draft = Readonly<{
  topic: Topic | null
  pressed: boolean
  exhibited: number | null
  notes: Readonly<Record<Topic, 0 | 1 | 2>>
  index: number | null | undefined // undefined is undecided, null is an explicit choice of silence.
  submitted: boolean
}>

export type Step =
  | { type: 'ask', topic: Topic }
  | { type: 'press' }
  | { type: 'show', index: number }
  | { type: 'back' }
  | { type: 'select', index: number | null }
  | { type: 'confirm' }

export function initialHearing(): Draft {
  const notes = Object.freeze({ witness: 0, trail: 0 })
  return Object.freeze({ topic: null, pressed: false, exhibited: null, notes, index: undefined, submitted: false })
}

function record(notes: Draft['notes'], topic: Topic, level: 1 | 2): Draft['notes'] {
  return notes[topic] >= level ? notes : Object.freeze({ ...notes, [topic]: level })
}

export function advance(draft: Draft, step: Step, count: number): Draft {
  if (draft.submitted || !Number.isSafeInteger(count) || count < 0) return draft
  const visible = (index: number) => Number.isInteger(index) && index >= 0 && index < count
  switch (step.type) {
    case 'ask':
    case 'back': {
      if (step.type === 'ask' && step.topic !== 'witness' && step.topic !== 'trail') return draft
      const topic = step.type === 'ask' ? step.topic : null
      if (topic === draft.topic && !draft.pressed && draft.exhibited === null) return draft
      const notes = topic === null ? draft.notes : record(draft.notes, topic, 1)
      return Object.freeze({ ...draft, topic, pressed: false, exhibited: null, notes })
    }
    case 'press':
      if (draft.topic === null || draft.pressed) return draft
      return Object.freeze({ ...draft, pressed: true, notes: record(draft.notes, draft.topic, 2) })
    case 'show':
      if (draft.topic === null || !visible(step.index) || draft.exhibited === step.index) return draft
      return Object.freeze({ ...draft, exhibited: step.index })
    case 'select':
      if (step.index === draft.index || (step.index !== null && !visible(step.index))) return draft
      return Object.freeze({ ...draft, index: step.index })
    case 'confirm':
      if (draft.index === undefined || (draft.index !== null && !visible(draft.index))) return draft
      return Object.freeze({ ...draft, submitted: true })
    default:
      step satisfies never
      return draft
  }
}

// One controller per revision. Lock before the callback so a re-entrant confirmation is inert.
export function hearingTurn(disputes: readonly { id: string }[], send: (action: { type: 'dispute', id: string | null }) => void) {
  let draft = initialHearing()
  return {
    get draft() { return draft },
    step(action: Step) {
      const next = advance(draft, action, disputes.length)
      if (next === draft) return
      draft = next
      if (next.submitted && next.index !== undefined) {
        const id = next.index === null ? null : disputes[next.index].id
        send({ type: 'dispute', id })
      }
    },
  }
}
