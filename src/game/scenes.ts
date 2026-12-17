// Переход сразу в нужную сцену, чтобы делать интерфейс, не проходя игру с начала.
//   ?scene=court                          суд, остальные ответы любые
//   ?scene=court&hide=separate&key=full   суд после этих решений
//   ?scene=court&dispute=caught           суд, где защиту поймали на лжи
// Партия проигрывается обычными действиями, поэтому сцена всегда соответствует правилам.

import { DECISIONS, type DecisionId } from './content.ts'
import { complete, disputable } from './court.ts'
import { act, isDecision, newGame, PHASES, skipped, view, type Action, type GameData, type GameState, type Phase } from './engine.ts'

const DISPUTES = ['ok', 'weak', 'caught'] as const
type DisputeResult = (typeof DISPUTES)[number]
type Scene = { phase: Phase; choices: GameState['choices']; dispute?: DisputeResult }

/** Состояние по параметрам адреса страницы. null для пустого запроса. */
export function sceneFrom(params: URLSearchParams, d: GameData): GameState | null {
  const scene = readScene(params)
  return scene ? plan(scene, d).state : null
}

/** Действия из новой партии до запрошенной сцены. */
export function sceneActions(params: URLSearchParams, d: GameData): Action[] | null {
  const scene = readScene(params)
  return scene ? plan(scene, d).actions : null
}

function readScene(params: URLSearchParams): Scene | null {
  if (!params.size) return null
  let phase: Phase | undefined
  let dispute: DisputeResult | undefined
  let choices: GameState['choices'] = {}
  const seen = new Set<string>()
  for (const [field, value] of params) {
    if (seen.has(field)) throw new Error(`${field}: параметр повторяется`)
    if (field === 'scene') phase = oneOf(field, value, PHASES)
    else if (field === 'dispute') dispute = oneOf(field, value, DISPUTES)
    else if (isChoiceField(field)) {
      const option = oneOf(field, value, Object.keys(DECISIONS[field].options))
      choices = { ...choices, [field]: option }
    }
    else {
      const name = /^[a-z][-a-z]{0,15}$/u.test(field) ? `${field}: ` : ''
      throw new Error(`${name}неизвестный параметр сцены`)
    }
    seen.add(field)
  }
  if (!phase) throw new Error('scene: обязательный параметр')
  return { phase, choices, dispute }
}

function isChoiceField(field: string): field is DecisionId {
  return Object.hasOwn(DECISIONS, field)
}

function oneOf<T extends string>(name: string, value: string, list: readonly T[]): T {
  const found = list.find((x) => x === value)
  if (found === undefined) throw new Error(`${name}: недопустимое значение, есть ${list.join(', ')}`)
  return found
}

/** Довести игру до фазы. Решения, которых нет в choices, берутся любые, с которыми до неё можно дойти. */
export function sceneAt(phase: Phase, d: GameData, choices: GameState['choices'] = {}, dispute?: DisputeResult): GameState {
  return plan({ phase, choices, dispute }, d).state
}

function plan({ phase, choices, dispute }: Scene, d: GameData): { state: GameState; actions: Action[] } {
  const target = PHASES.indexOf(phase)
  if (target < 0) throw new Error('scene: неизвестная фаза')
  if (dispute !== undefined && phase !== 'court' && phase !== 'end') {
    throw new Error('dispute: оспаривание доступно только после защиты')
  }
  const requested = Object.keys(choices).map((id) => {
    if (!isChoiceField(id)) throw new Error('неизвестное поле решения')
    if (PHASES.indexOf(id) >= target) throw new Error(`${id}: к этой сцене решение ещё не принято`)
    if (skipped(id, choices)) throw new Error(`${id}: до сцены нельзя дойти с пропущенным решением`)
    return id
  })

  for (const answers of complete(choices)) {
    if (skipped(phase, answers) || requested.some((id) => answers[id] !== choices[id])) continue
    const result = playTo(phase, answers, d, dispute)
    if (result) return result
  }
  throw new Error(`${dispute ? 'dispute' : 'scene'}: до сцены нельзя дойти с выбранными параметрами`)
}

function playTo(phase: Phase, answers: GameState['choices'], d: GameData, dispute?: DisputeResult) {
  let s = newGame()
  const actions: Action[] = []
  while (s.phase !== phase) {
    if (s.phase === 'end') return null
    const a = step(s, answers, d, dispute)
    if (!a) return null
    s = act(s, a, d).state
    actions.push(a)
  }
  return { state: s, actions }
}

function step(s: GameState, answers: GameState['choices'], d: GameData, dispute?: DisputeResult): Action | null {
  if (isDecision(s.phase)) {
    const option = answers[s.phase]
    return option === undefined ? null : { type: 'choose', option }
  }
  if (s.phase === 'defense') {
    if (!dispute) return { type: 'dispute', id: null }
    const pick = disputable(s, d).find((x) => x.result === dispute)
    return pick ? { type: 'dispute', id: pick.id } : null
  }
  const { hunt } = view(s, d)
  if (!hunt) return { type: 'continue' }
  // Верное письмо ищем перебором: так не нужно хранить ответ отдельно от сценария.
  for (const { address: as } of hunt.payees)
    for (const amount of hunt.amounts)
      for (const day of hunt.days) {
        const a: Action = { type: 'attack', as, amount, day }
        if (act(s, a, d).events.some((e) => e.type === 'attack' && e.result === 'ok')) return a
      }
  throw new Error(`${s.phase}: среди вариантов нет верного письма, проверьте scenario.json и HUNT_DAYS`)
}
