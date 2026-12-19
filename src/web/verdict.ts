import type { SceneView } from '../game/engine.ts'
import type { gameAudio } from '../sound/game-audio.ts'
import { node } from './elements.ts'
import type { Language } from './i18n.ts'
import { chargeNames, trialText } from './trial-text.ts'

type Verdict = NonNullable<SceneView['verdict']>

const copy = {
  ru: { city: 'Астана', court: 'Суд', skip: 'Пропустить', file: 'Уголовное дело' },
  en: { city: 'Astana', court: 'Court', skip: 'Skip', file: 'Criminal case' },
}

function seal(language: Language) {
  const text = copy[language]
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 80 44')
  const scales = document.createElementNS(svg.namespaceURI, 'path')
  scales.setAttribute('d', 'M40 3v35m-14 3h28M32 38h16M10 12l30-5 30 5M4 28l9-16 9 16H4q9 13 18 0M58 28l9-16 9 16H58q9 13 18 0M36 5l4-4 4 4-4 5z')
  svg.append(scales)
  return node('span', 'sentence-seal', node('b', '', text.court), svg, node('span', '', text.city))
}

// Only an accepted defense → court transition calls this. Restored and translated rulings stay still.
export function pronounce(host: HTMLElement, verdict: Verdict, challenged: SceneView['challenged'],
  language: Language, audio: Pick<ReturnType<typeof gameAudio>, 'verdictCues'>) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  if (reduced.matches || document.body.classList.contains('still') || document.hidden) return
  const text = trialText[language]
  const local = copy[language]
  const heading = node('header', 'sentence-head', node('span', '', local.file), node('strong', '', text.verdict),
    node('span', '', local.city))
  const paper = node('div', 'sentence-paper', heading)
  paper.setAttribute('aria-hidden', 'true')
  for (const [index, charge] of verdict.charges.entries()) {
    const name = language === 'en' ? chargeNames[charge.id] : charge.name
    const row = node('div', 'sentence-row', node('span', '', String(index + 1).padStart(2, '0')),
      node('span', 'sentence-count', name), node('b', '', text.status[charge.status]))
    row.style.setProperty('--order', String(index))
    row.dataset.chargeId = charge.id
    row.dataset.status = charge.status
    row.toggleAttribute('data-struck', Boolean(challenged?.weakened.includes(charge.id)))
    paper.append(row)
  }
  const term = node('strong', 'sentence-term', text.years(verdict.years))
  const stamp = seal(language)
  paper.append(node('footer', 'sentence-foot', node('span', '', text.term, term), stamp))
  const skip = node('button', 'sentence-skip', local.skip)
  skip.dataset.skipVerdict = ''
  const scene = node('dialog', 'pronouncement', node('div', 'sentence-room'), paper, skip)
  scene.setAttribute('aria-label', text.verdict)
  scene.dataset.light = verdict.years <= 4 ? 'dawn' : 'night'
  const controller = new AbortController()
  const { signal } = controller
  function finish() {
    if (signal.aborted) return
    controller.abort()
    scene.close()
    scene.remove()
  }
  host.append(scene)
  scene.showModal()
  const cues = audio.verdictCues()
  term.addEventListener('animationstart', () => cues?.print(signal), { signal })
  stamp.addEventListener('animationstart', () => cues?.stamp(signal), { signal })
  scene.addEventListener('click', finish, { signal })
  scene.addEventListener('cancel', finish, { signal })
  reduced.addEventListener('change', finish, { signal })
  document.addEventListener('visibilitychange', finish, { signal })
  // The CSS timeline also owns dismissal. Never trap the player if animations are disabled.
  const timeline = scene.getAnimations().find(item => item instanceof CSSAnimation && item.animationName === 'pronounce')
  if (timeline) void timeline.finished.then(finish, finish)
  else finish()
}
