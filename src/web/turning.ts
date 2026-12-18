import type { SceneView } from '../game/engine.ts'
import { icon, node } from './elements.ts'
import { ledger } from './trial.ts'
import { huntText } from './hunt/text.ts'
import { intro, type Language } from './i18n.ts'
import { englishQuestions, turningText } from './turning-text.ts'

type Controls = {
  language: Language
  choose: (option: string) => void
  next: () => void
  restart: () => void
  mountLanguage: (panel: HTMLElement) => void
}

const reduced = matchMedia('(prefers-reduced-motion: reduce)')

function button(name: string, run: () => void, ...parts: (Node | string)[]) {
  const el = node('button', '', ...parts)
  el.dataset[name] = ''
  el.onclick = run
  return el
}

function heading(title: string, act: string, text: string) {
  const h1 = node('h1', '', title)
  h1.id = 'turning-title'
  h1.tabIndex = -1
  return node('div', 'narration',
    node('div', 'turn-signature', h1, node('i', ''), node('span', '', act)),
    node('p', '', text))
}

function gauge(name: string, label: string, value: number, language: Language) {
  const text = Math.round(value * 100) + (language === 'en' ? '%' : ' %')
  const meter = node('meter', '')
  meter.value = value
  meter.setAttribute('aria-label', label)
  meter.setAttribute('aria-valuetext', text)
  const stat = node('label', 'stat', node('span', '', label), node('strong', '', text), meter)
  stat.dataset.progress = name
  return stat
}

function readings(progress: NonNullable<SceneView['progress']>, time: number, language: Language) {
  const text = turningText[language]
  const remaining = node('strong', '', String(time))
  remaining.dataset.time = String(time)
  return node('section', 'readings',
    node('div', 'observer', node('div', 'iris'), node('span', '', 'AQYL')),
    node('div', 'gauges', gauge('linked', text.linked, progress.linked, language),
      gauge('traced', text.traced, progress.traced, language), gauge('named', text.named, progress.named, language)),
    node('div', 'turn-reserve', node('small', '', text.remaining), remaining))
}

function stage(frame: SceneView, { choose, next, language }: Controls) {
  const text = turningText[language]
  const act = huntText[language].act
  const scene = node('section', 'turn-scene')
  scene.setAttribute('aria-labelledby', 'turning-title')
  if (frame.phase === 'hunt:target3' && frame.target) {
    const marks = node('div', 'monitors')
    for (const fact of frame.graph.nodes) {
      if (fact.kind !== 'sealed' || fact.opened) continue
      const mark = node('figure', 'sealed', icon('turn-locked'), node('figcaption', '', text.sealed))
      mark.dataset.sealed = ''
      marks.append(mark)
    }
    const address = frame.target.address
    scene.append(heading(text.third, act, text.noPublic),
      node('div', 'known', node('span', '', text.known), node('b', '', address.slice(0, 6) + '…' + address.slice(-4))),
      marks)
    if (frame.canContinue) scene.append(button('next', next, text.next, icon('arrow')))
    return scene
  }

  const { decision, progress, time } = frame
  if (decision?.id !== 'receive' && decision?.id !== 'dest') throw new Error('Сцене нужен вопрос.')
  const translation = language === 'en' ? englishQuestions[decision.id] : undefined
  const question = translation?.question ?? decision.question
  const labels: Readonly<Record<string, string>> | undefined = translation?.options
  const receive = decision.id === 'receive'
  if (receive) scene.append(heading(text.receive, act, question))
  else if (progress && time !== null) {
    scene.append(readings(progress, time, language), heading(text.dest, text.actII, question))
  } else throw new Error('Сцене нужны данные расследования.')

  const choices = node('div', receive ? 'monitors' : 'destinations')
  choices.setAttribute('role', 'group')
  choices.setAttribute('aria-label', question)
  for (const option of decision.options) {
    const { id } = option
    const symbol = icon('turn-' + id)
    if (receive) {
      symbol.classList.add('gem')
      symbol.setAttribute('viewBox', '0 0 86 86')
      const frame = document.createElementNS('http://www.w3.org/2000/svg', 'use')
      frame.setAttribute('href', '#turn-frame')
      symbol.prepend(frame)
    }
    const choice = button('choice', () => choose(id), symbol, node('span', '', labels?.[id] ?? option.text), icon('arrow'))
    choice.dataset.choice = id
    choices.append(choice)
  }
  scene.append(choices)
  return scene
}

function explain(frame: SceneView, text: typeof turningText.ru) {
  const info = node('section', 'turn-help')
  if (frame.phase === 'receive') {
    info.append(node('p', '', text.receiveHint),
      node('p', '', node('b', '', text.same), text.sameHint),
      node('p', '', node('b', '', text.fresh), text.freshHint))
  } else if (frame.phase === 'hunt:target3') {
    info.append(node('p', '', text.privacy),
      node('p', '', text.proceed))
  } else {
    info.append(node('p', '', text.readings),
      node('p', '', node('b', '', text.drop), text.dropHint),
      node('p', '', node('b', '', text.exchange), text.exchangeHint))
  }
  info.append(node('p', 'turn-trust', text.trust(frame.trust)))
  return info
}

function navigation(root: HTMLElement, scene: HTMLElement, frame: SceneView, { language, restart, mountLanguage }: Controls) {
  const text = turningText[language]
  const common = huntText[language]
  const panel = node('dialog', 'turn-panel')
  panel.setAttribute('aria-labelledby', 'turn-panel-title')
  const restore = button('restore', toggle, common.back)
  restore.hidden = true
  const menu = button('turningMenu', openMenu, icon('menuMark'))
  menu.setAttribute('aria-label', common.menu)
  const help = button('hint', () => open(text.hint, explain(frame, text)), text.hint)
  const tools = node('div', 'turn-tools', menu, help)
  if (frame.phase === 'dest') {
    tools.append(button('case', () => {
      const file = ledger(frame, language)
      file.open = true
      open('AQYL', file)
    }, icon('folder'), text.caseFile))
  }
  root.append(tools, scene, restore, panel)

  function toggle() {
    if (panel.open) close()
    scene.hidden = tools.hidden = !scene.hidden
    restore.hidden = !scene.hidden
    root.classList.toggle('turn-clean', scene.hidden)
    const focus = scene.hidden ? restore : scene.querySelector('h1')
    focus?.focus({ preventScroll: true })
  }

  function close() {
    panel.close()
    panel.replaceChildren()
  }

  function open(label: string, ...contents: Node[]) {
    const heading = node('h2', '', label)
    heading.id = 'turn-panel-title'
    const x = button('close', close, icon('x'))
    x.setAttribute('aria-label', text.close)
    panel.replaceChildren(node('header', '', heading, x), ...contents)
    if (!panel.open) panel.showModal()
    panel.scrollTop = 0
    panel.querySelector<HTMLElement>('[data-resume]')?.focus({ preventScroll: true })
  }

  function openMenu() {
    // После смены языка прежняя кнопка уже вне DOM. Диалог вернёт фокус на новую.
    if (!panel.open) menu.focus({ preventScroll: true })
    const still = document.body.classList.contains('still')
    const motion = button('motion', () => {
      document.body.classList.toggle('still')
      openMenu()
      panel.querySelector<HTMLElement>('[data-motion]')?.focus()
    }, reduced.matches ? common.systemMotion : still ? common.motionOn : common.motionOff, icon('arrow'))
    motion.disabled = reduced.matches
    open(text.winter, button('resume', close, text.resume, icon('arrow')),
      button('art', toggle, text.hide, icon('arrow')), motion,
      button('restart', () => { close(); restart() }, common.restart, icon('arrow')))
    const footer = node('div', 'turn-language')
    if (language === 'en' && frame.phase === 'dest') footer.append(node('p', 'note', intro.en.coverage))
    panel.append(footer)
    mountLanguage(footer)
  }

  panel.oncancel = event => { event.preventDefault(); close() }
  panel.onclick = event => {
    if (event.target !== panel) return
    const box = panel.getBoundingClientRect()
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) close()
  }
  root.addEventListener('turn-hide', toggle)
  return openMenu
}

document.addEventListener('keydown', event => {
  const root = document.querySelector('.turning')
  if (!root || event.ctrlKey || event.altKey || event.metaKey || document.querySelector('dialog[open]')) return
  if (event.repeat) {
    if (event.key === 'Enter' || event.code === 'Space') event.preventDefault()
    return
  }
  if (event.code === 'KeyH' || (event.key === 'Escape' && root.classList.contains('turn-clean'))) {
    event.preventDefault()
    root.dispatchEvent(new Event('turn-hide'))
  } else if (event.key === 'Escape') {
    event.preventDefault()
    root.querySelector<HTMLButtonElement>('[data-turning-menu]')?.click()
  }
})

export function turning(frame: SceneView, controls: Controls) {
  const root = node('article', 'turning')
  const art = node('div', 'turn-decor')
  art.setAttribute('aria-hidden', 'true')
  art.innerHTML = `<svg class="defs"><defs>
   <symbol id="turn-frame" viewBox="0 0 86 86"><path d="M43 1 85 43 43 85 1 43Z" opacity=".54" stroke-width=".95"/><path d="M43 9 77 43 43 77 9 43Z" stroke-width="1.25"/><path d="m32 10 11-10 11 10M32 76l11 10 11-10M10 32 0 43l10 11m66-22 10 11-10 11"/></symbol>
   <symbol id="turn-same" viewBox="0 0 86 86"><path d="M29 35h28v19H29zM29 35l14 11 14-11M29 54l10-11m8 0 10 11M32 30h22"/></symbol>
   <symbol id="turn-fresh" viewBox="0 0 86 86"><path d="M27 33h27v20H27zM27 33l13.5 11L54 33M27 53l10-11m8 0 9 9"/><path stroke-width="5" stroke="#10151c" d="M55 47v12m-6-6h12"/><path d="M55 47v12m-6-6h12"/></symbol>
   <symbol id="turn-locked" viewBox="0 0 82 90"><path d="M18 38h46v36H18Z M24 38V25a17 17 0 0 1 34 0v13 M30 38V25a11 11 0 0 1 22 0v13"/><path d="M41 48l5 6-5 6-5-6ZM41 60v5M13 44v24M69 44v24M30 80h22"/></symbol>
   <symbol id="turn-drop" viewBox="0 0 40 40"><circle cx="16" cy="13" r="6"/><path d="M5 33a11 11 0 0 1 22 0M26 8a6 6 0 0 1 0 11m3 4q6 3 6 10"/></symbol>
   <symbol id="turn-exchange" viewBox="0 0 40 40"><path d="M3 15 20 5l17 10H3Zm2 17h30M3 36h34M9 19v10m7-10v10m8-10v10m7-10v10"/></symbol>
  </defs></svg>`
  art.insertAdjacentHTML('beforeend', frame.phase === 'dest'
    ? '<div class="turn-office"><div class="bureau"><i class="office-wall"></i><i class="reflection"></i></div></div>'
    : `<div class="turn-home"><div class="turn-world">
        <i class="turn-room"></i>
        <svg class="turn-snow" viewBox="0 0 1672 941"><use href="#snow"/></svg>
        <i class="turn-desk"></i><i class="lamp"></i>
      </div></div>`)
  root.append(art, node('div', 'turn-shade'))
  const openMenu = navigation(root, stage(frame, controls), frame, controls)
  root.onpointermove = event => {
    if (event.pointerType === 'touch' || reduced.matches || document.body.classList.contains('still')) return
    const travel = Math.min(7, innerWidth * .008, innerHeight * .014)
    root.style.setProperty('--dx', (1 - 2 * event.clientX / innerWidth) * travel + 'px')
    root.style.setProperty('--dy', (1 - 2 * event.clientY / innerHeight) * travel * .55 + 'px')
  }
  root.onpointerleave = () => {
    root.style.removeProperty('--dx')
    root.style.removeProperty('--dy')
  }
  return { root, openMenu }
}
