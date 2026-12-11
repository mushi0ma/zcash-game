// Переход сразу в нужную сцену, чтобы делать интерфейс, не проходя игру с начала.
//   ?scene=court                          суд, остальные ответы любые
//   ?scene=court&hide=separate&key=full   суд после этих решений
//   ?scene=court&dispute=caught           суд, где защиту поймали на лжи
// Партия проигрывается обычными действиями, поэтому сцена всегда соответствует правилам.

import { DECISIONS, type DecisionId } from './content.ts'
import { complete, disputable } from './court.ts'
import { act, isDecision, newGame, PHASES, view, type Action, type GameData, type GameState, type Phase } from './engine.ts'

const DISPUTES = ['ok', 'weak', 'caught'] as const
type DisputeResult = (typeof DISPUTES)[number]

/** Состояние по параметрам адреса страницы. null, если сцена не указана. Опечатка в параметрах бросает ошибку. */
export function sceneFrom(params: URLSearchParams, d: GameData): GameState | null {
  const scene = params.get('scene')
  if (scene === null) return null
  const phase = oneOf('scene', scene, PHASES)
  const choices: GameState['choices'] = {}
  for (const id of Object.keys(DECISIONS) as DecisionId[]) {
    const option = params.get(id)
    if (option !== null) choices[id] = oneOf(id, option, Object.keys(DECISIONS[id].options))
  }
  const dispute = params.get('dispute')
  return sceneAt(phase, d, choices, dispute === null ? undefined : oneOf('dispute', dispute, DISPUTES))
}

function oneOf<T extends string>(name: string, value: string, list: readonly T[]): T {
  const found = list.find((x) => x === value)
  if (!found) throw new Error(`${name}=${value}: такого значения нет, есть ${list.join(', ')}`)
  return found
}

/** Довести игру до фазы. Решения, которых нет в choices, берутся любые, с которыми до неё можно дойти. */
export function sceneAt(phase: Phase, d: GameData, choices: GameState['choices'] = {}, dispute?: DisputeResult): GameState {
  for (const answers of complete(choices)) {
    // complete() убирает решения, которые при таких ответах не задаются. Молча их терять нельзя.
    if (Object.keys(choices).some((id) => !(id in answers))) continue
    const s = playTo(phase, answers, d, dispute)
    if (s) return s
  }
  const asked = [...Object.entries(choices).map(([k, v]) => `${k}=${v}`), ...(dispute ? [`dispute=${dispute}`] : [])]
  throw new Error(`до сцены ${phase} нельзя дойти${asked.length ? ` с ответами ${asked.join(', ')}` : ''}`)
}

function playTo(phase: Phase, answers: GameState['choices'], d: GameData, dispute?: DisputeResult): GameState | null {
  let s = newGame()
  while (s.phase !== phase) {
    if (s.phase === 'end') return null
    const a = step(s, answers, d, dispute)
    if (!a) return null
    s = act(s, a, d).state
  }
  return s
}

function step(s: GameState, answers: GameState['choices'], d: GameData, dispute?: DisputeResult): Action | null {
  if (isDecision(s.phase)) return { type: 'choose', option: answers[s.phase]! }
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
