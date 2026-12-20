import type { SceneView } from '../../game/engine.ts'
import type { Language } from '../i18n.ts'
import { icon, node } from '../elements.ts'
import { endingPage } from './ending.ts'
import { fieldNotes } from './notes.ts'
import { turnPage, type Page, type ReadingEvent } from './reader.ts'

const art = {
  prologue: 'apartment-inside', 'hunt:target1': 'marat', 'hunt:target2': 'timur',
  receive: 'apartment-inside', 'hunt:target3': 'apartment-inside', dest: 'apartment-outside',
  hide: 'apartment-inside', key: 'damir-05', account: 'damir-05', cash: 'apartment-outside',
  defense: 'damir-witness', court: 'court-04', end: 'apartment-outside',
} satisfies Record<SceneView['phase'], string>

function notebook(frame: SceneView, language: Language) {
  const { title, goal, entries } = fieldNotes(frame, language)
  const image = new Image()
  image.alt = ''
  image.onerror = () => image.remove()
  const picture = art[frame.phase]
  image.src = import.meta.env.BASE_URL + 'hunt/art/' + picture + '.png'
  const paper = node('section', 'field-paper')
  paper.setAttribute('aria-live', 'polite')
  const options = node('div', 'field-tabs')
  const tabs = entries.map((entry, i) => {
    const tab = node('button', '', entry.tab ?? entry.title)
    tab.dataset.noteTab = String(i)
    tab.onclick = () => { if (tab.isConnected) read(i) }
    return tab
  })
  if (tabs.length > 1) options.append(...tabs)
  function read(n: number) {
    tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String(n === i)))
    const entry = entries[n]
    const heading = node('h3', '', entry.title)
    paper.classList.toggle('is-error', Boolean(frame.hunt?.tried.length) && n === 0)
    paper.replaceChildren(heading)
    if (entry.mark) paper.append(node('p', 'field-mark', entry.mark))
    paper.append(node('p', 'field-text', entry.text))
    if (entry.result) paper.append(node('p', 'field-result', entry.result))
  }
  read(0)
  const label = language === 'ru' ? 'Записная книжка' : 'Field notes'
  const sheet = node('section', 'field-scene', node('div', 'field-art', image),
    node('div', 'field-copy', node('p', 'field-label', label), node('h2', '', title),
      node('p', 'field-goal', goal), options, paper))
  sheet.dataset.picture = picture
  return sheet
}

function openReader(frame: SceneView, language: Language, source: HTMLButtonElement, start: 'epilogue' | 'notes') {
  const ended = frame.phase === 'end' && Boolean(frame.verdict)
  const ru = language === 'ru'
  const body = node('div', '')
  body.dataset.readerBody = ''
  body.tabIndex = -1
  const nav = node('footer', 'reader-nav')
  const dialog = node('dialog', 'afterword-reader', body, nav)
  dialog.setAttribute('aria-label', source.getAttribute('aria-label') ?? source.textContent)
  let page: Page = 'closed'
  function action(event: ReadingEvent, label: string, ...parts: (string | Node)[]) {
    const button = node('button', '', ...parts)
    button.dataset.read = event
    button.setAttribute('aria-label', label)
    button.onclick = () => { if (dialog.open && nav.contains(button)) change(event) }
    return button
  }
  function change(event: ReadingEvent) {
    const next = turnPage(page, event, ended)
    if (next === page) return
    page = next
    if (page === 'closed') {
      dialog.close()
      dialog.remove()
      if (event !== 'redraw' && source.isConnected) source.focus({ preventScroll: true })
      return
    }
    dialog.dataset.reading = page
    const back = ru ? 'Назад' : 'Back'
    const done = ru ? 'К делу' : 'Back to case'
    const close = ru ? 'Закрыть' : 'Close'
    nav.replaceChildren()
    if (page === 'notes') {
      body.replaceChildren(notebook(frame, language))
      const resume = ru ? 'Вернуться' : 'Return'
      nav.append(action('close', resume, icon('arrow'), resume))
    } else {
      const first = page === 'first'
      body.replaceChildren(endingPage(frame, language, first ? 0 : 1))
      nav.append(first ? action('close', close, icon('x'), close) : action('back', back, icon('arrow'), back))
      const label = first ? (ru ? 'Читать дальше' : 'Continue') : done
      nav.append(node('span', 'reader-position', first ? '01 / 02' : '02 / 02'), action('next', label, label, icon('arrow')))
    }
    if (!dialog.open) {
      document.body.append(dialog)
      dialog.showModal()
    }
    body.scrollTop = 0
    body.focus({ preventScroll: true })
  }
  dialog.oncancel = event => { event.preventDefault(); change('close') }
  dialog.onkeydown = event => {
    event.stopPropagation()
    if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault()
    if (event.repeat || event.altKey || event.metaKey || event.ctrlKey) return
    if (event.key === 'ArrowRight') change('next')
    if (event.key === 'ArrowLeft') change('back')
  }
  change(start)
  return () => change('redraw')
}

// A sheet belongs to one rendering, including one disclosure level and one replay.
export function createReader() {
  let dismiss: (() => void) | undefined
  const triggers = new Set<HTMLButtonElement>()
  function clear() {
    dismiss?.()
    dismiss = undefined
    for (const button of triggers) button.remove()
    triggers.clear()
  }
  function button(frame: SceneView, language: Language, kind: 'epilogue' | 'notes') {
    const ru = language === 'ru'
    const epilogue = kind === 'epilogue'
    const label = epilogue ? (ru ? 'Читать эпилог' : 'Read epilogue') : (ru ? 'Записки' : 'Notes')
    const trigger = node('button', 'reader-open', icon(epilogue ? 'open-book' : 'journal'), node('span', '', label))
    trigger.dataset.readerOpen = kind
    trigger.setAttribute('aria-label', epilogue ? label : ru ? 'Записки героя' : 'Field notes')
    trigger.setAttribute('aria-haspopup', 'dialog')
    trigger.onclick = () => {
      if (!triggers.has(trigger) || !trigger.isConnected || !trigger.getClientRects().length) return
      const modal = document.querySelector('dialog[open]')
      if (document.querySelector('.afterword-reader[open]') || (modal && !modal.contains(trigger))) return
      dismiss = openReader(frame, language, trigger, kind)
    }
    triggers.add(trigger)
    return trigger
  }
  return { button, clear }
}
