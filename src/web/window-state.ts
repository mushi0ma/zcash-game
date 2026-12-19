type Channel = 'drop' | 'exchange'
type Action = { type: 'continue' } | { type: 'choose'; option: Channel }

export type Draft = Readonly<
  | { kind: 'target'; checked: boolean }
  | { kind: 'dest'; channel: Channel | null }
  | { kind: 'done' }
>

export type Step =
  | { type: 'inspect' }
  | { type: 'next' }
  | { type: 'pick'; channel: Channel }
  | { type: 'cancel' }
  | { type: 'confirm' }

export function windowTurn(phase: 'hunt:target3' | 'dest', send: (action: Action) => void) {
  let draft: Draft = phase === 'hunt:target3'
    ? Object.freeze({ kind: 'target', checked: false })
    : Object.freeze({ kind: 'dest', channel: null })

  function commit(action: Action) {
    draft = Object.freeze({ kind: 'done' })
    send(action)
  }

  return {
    get draft() { return draft },
    step(step: Step) {
      switch (step.type) {
        case 'inspect':
          if (draft.kind === 'target') draft = Object.freeze({ kind: 'target', checked: !draft.checked })
          return
        case 'next':
          if (draft.kind === 'target') commit({ type: 'continue' })
          return
        case 'pick':
          if (draft.kind === 'dest' && draft.channel !== step.channel
            && (step.channel === 'drop' || step.channel === 'exchange')) {
            draft = Object.freeze({ kind: 'dest', channel: step.channel })
          }
          return
        case 'cancel':
          if (draft.kind === 'dest' && draft.channel !== null) draft = Object.freeze({ kind: 'dest', channel: null })
          return
        case 'confirm':
          if (draft.kind === 'dest' && draft.channel !== null) commit({ type: 'choose', option: draft.channel })
          return
        default:
          step satisfies never
      }
    },
  }
}
