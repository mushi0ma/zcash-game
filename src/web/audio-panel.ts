import type { gameAudio } from '../sound/game-audio.ts'
import type { Language } from './i18n.ts'
import { icon, node } from './elements.ts'

const copy = {
  ru: {
    title: 'Настройки звука', label: 'Звук', temporary: 'Настройки действуют до перезагрузки.', on: 'Вкл.', off: 'Выкл.', close: 'Закрыть',
    master: 'Общая громкость', ambience: 'Музыка', effects: 'Эффекты', unavailable: 'Браузер заблокировал звук.',
  },
  en: {
    title: 'Sound settings', label: 'Sound', temporary: 'Settings reset on reload.', on: 'On', off: 'Off', close: 'Close',
    master: 'Master volume', ambience: 'Music', effects: 'Effects', unavailable: 'Your browser blocked audio.',
  },
}

export function soundSettings(audio: ReturnType<typeof gameAudio>, language: Language) {
  const trigger = document.getElementById('sound-settings')!
  const text = copy[language]
  function refresh() {
    const quiet = audio.muted || audio.levels.master === 0 || audio.unavailable
    trigger.title = text.title
    trigger.setAttribute('aria-label', text.title + ' · ' + (quiet ? text.off : text.on))
    trigger.replaceChildren(icon(quiet ? 'speaker-off' : 'speaker'))
  }
  refresh()
  trigger.onclick = () => {
    const panel = node('dialog', '')
    panel.id = 'audio-panel'
    panel.setAttribute('aria-labelledby', 'audio-title')
    const title = node('h2', '', text.title)
    title.id = 'audio-title'
    const close = node('button', '', icon('x'))
    close.dataset.audioClose = ''
    close.setAttribute('aria-label', text.close)
    close.onclick = () => panel.close()
    const toggle = node('button', '')
    toggle.dataset.mute = ''
    toggle.setAttribute('role', 'switch')
    toggle.setAttribute('aria-label', text.label)
    const notice = node('p', '')
    notice.setAttribute('role', 'status')
    function update() {
      notice.textContent = audio.unavailable ? text.unavailable : audio.temporary ? text.temporary : ''
      notice.hidden = !notice.textContent
      toggle.setAttribute('aria-checked', String(!audio.muted))
      toggle.replaceChildren(text.label, node('span', '', audio.muted ? text.off : text.on))
      refresh()
    }
    toggle.onclick = () => { audio.toggle(); update() }
    update()
    panel.append(node('header', '', title, close), toggle)
    for (const channel of ['master', 'ambience', 'effects'] as const) {
      const input = node('input', '')
      input.type = 'range'
      input.dataset.volume = channel
      input.value = String(Math.round(audio.levels[channel] * 100))
      const amount = node('span', '', input.value + '%')
      amount.setAttribute('aria-hidden', 'true')
      input.oninput = () => {
        audio.volume(channel, input.valueAsNumber)
        amount.textContent = input.value + '%'
        update()
      }
      panel.append(node('label', '', text[channel], amount, input))
    }
    panel.append(notice)
    panel.onclose = () => panel.remove()
    panel.onclick = event => {
      if (event.target !== panel) return
      const r = panel.getBoundingClientRect()
      if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) panel.close()
    }
    document.body.append(panel)
    panel.showModal()
  }
}
