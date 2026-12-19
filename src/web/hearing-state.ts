export type Topic = 'witness' | 'trail'

// Only positions in the current defense frame survive a change of language or disclosure.
export type Draft = Readonly<{
  topic: Topic | null
  pressed: boolean
  exhibited: number | null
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
  return Object.freeze({ topic: null, pressed: false, exhibited: null, index: undefined, submitted: false })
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
      return Object.freeze({ ...draft, topic, pressed: false, exhibited: null })
    }
    case 'press':
      if (draft.topic === null || draft.pressed) return draft
      return Object.freeze({ ...draft, pressed: true })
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
