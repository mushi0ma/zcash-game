import type { gameAudio } from '../../sound/game-audio.ts'
import { icon, node } from '../elements.ts'
import type { Language } from '../i18n.ts'
import { frames } from './frames.ts'
import { createPlayback } from './lifecycle.ts'
import type { Motion } from './model.ts'

type Audio = Pick<ReturnType<typeof gameAudio>, 'motion'>
const titles = {
  ru: { verdict: 'Приговор', underline: 'Совпадение в чеках', glass: 'Следствие AQYL', ink: 'Записка к платежу', skip: 'Пропустить' },
  en: { verdict: 'Verdict', underline: 'Matching receipts', glass: 'AQYL investigation', ink: 'Payment memo', skip: 'Skip' },
}

/** The underlying screen is ready before the transition starts. Playback never writes a save. */
export function filmPlayer(audio: Audio) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let close: (() => void) | undefined

  function play(shot: Motion | null, language: Language) {
    if (!shot || document.hidden || close) return
    const still = reduced.matches || document.body.classList.contains('still')
    const life = createPlayback(shot.kind === 'verdict' ? shot.years : shot.kind, still ? 'reduced' : 'action')
    if (life.phase === 'done') return

    const label = titles[language]
    const canvas = node('canvas', '')
    canvas.setAttribute('aria-hidden', 'true')
    const skip = node('button', '', label.skip, icon('go'))
    const scene = node('dialog', 'casefall', canvas, skip)
    scene.dataset.film = shot.kind
    scene.setAttribute('aria-label', label[shot.kind])
    const controller = new AbortController()
    const { signal } = controller
    let renderer: Awaited<ReturnType<typeof import('./art/index.ts').prepare>> | undefined
    let stopSound: (() => void) | undefined
    function finish() {
      if (!life.finish()) return
      controller.abort()
      close = undefined
      scene.close()
      scene.remove()
      stopSound?.()
      renderer?.dispose()
    }
    close = finish

    const start = async () => {
      document.body.append(scene)
      scene.showModal()
      scene.addEventListener('click', finish, { signal })
      scene.addEventListener('cancel', finish, { signal })
      canvas.addEventListener('webglcontextlost', finish, { signal })
      reduced.addEventListener('change', finish, { signal })
      document.addEventListener('visibilitychange', finish, { signal })
      window.addEventListener('pagehide', finish, { signal })
      // Network or GPU failures must never strand the player on the loading frame.
      AbortSignal.timeout(4000).addEventListener('abort', () => {
        if (life.phase === 'loading') finish()
      }, { signal })
      const { prepare } = await import('./art/index.ts')
      if (signal.aborted) return
      const art = await prepare(canvas, shot, language === 'ru', signal)
      if (!life.start()) {
        art.dispose()
        return
      }
      renderer = art
      art.draw(0)
      const startTime = performance.now()
      const sound = shot.kind !== 'verdict' ? shot.kind : shot.years === 0 ? 'zero' : shot.years < 7 ? 'mid' : 'heavy'
      stopSound = audio.motion(sound, shot.kind === 'verdict' ? shot.charges.filter(c => c.struck).length : 0)
      scene.dataset.frame = life.frame(0)
      frames(window, startTime, seconds => {
        const frame = life.frame(seconds)
        if (frame === 'done') return finish()
        try {
          art.draw(seconds)
          if (scene.dataset.frame !== frame) scene.dataset.frame = frame
        } catch {
          finish()
        }
      }, signal)
    }
    void start().catch(finish)
  }

  return { play, cancel: () => close?.() }
}
