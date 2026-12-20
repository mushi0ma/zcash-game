import { projectScene, type Action, type GameEvent } from '../game/engine.ts'
import { createReader } from './afterword/book.ts'
import { errorNote } from './afterword/notes.ts'
import { filmPlayer } from './casefall/player.ts'
import { incomingNote, matchedReceipts, pronouncement, publicEpisodes, type Episode } from './casefall/model.ts'
import { gameAudio } from '../sound/game-audio.ts'
import { soundSettings } from './audio-panel.ts'
import { loadData } from './data.ts'
import { intro, readLanguage, saveLanguage, type Language } from './i18n.ts'
import { openGame } from './game-save.ts'
import { turning } from './turning.ts'
import { windowTurn } from './window-state.ts'
import { startDesk } from './hunt/desk.ts'
import { huntText } from './hunt/text.ts'
import { messages } from './hunt/letter.ts'
import { hearingTurn, type Step } from './hearing-state.ts'
import { trial } from './trial.ts'
import { comparison, leaveReplay, replayEntry, replayText } from './replay.ts'
import { icon, node } from './elements.ts'
import { trail, chapterName } from './trail.ts'
import { setupAmbience } from './hunt/ambience.ts'
import { closeBook, confirmRestart, showHunt, showMenu, type HuntUpdate } from './hunt/book.ts'

const byId = (id: string) => document.getElementById(id)!
const stage = byId('stage')
const cover = byId('cover')
const after = byId('after')
const moment = byId('moment')
const notice = byId('notice')
const feedback = byId('feedback')
const warning = byId('save-status')
const picker = byId('language')
const audio = gameAudio()
let language = readLanguage()

function languagePicker(container: HTMLElement, onChange: () => void) {
  container.append(picker)
  const ru = byId('language-ru')
  const en = byId('language-en')
  const note = byId('language-note')
  function refresh() {
    const text = intro[language]
    soundSettings(audio, language)
    byId('locales').setAttribute('aria-label', text.language)
    ru.setAttribute('aria-pressed', String(language === 'ru'))
    en.setAttribute('aria-pressed', String(language === 'en'))
    note.textContent = note.hidden ? '' : text.temporary
  }
  function choose(next: Language) {
    language = next
    note.hidden = saveLanguage(language)
    refresh()
    onChange()
    byId('language-' + language).focus()
  }
  ru.onclick = () => choose('ru')
  en.onclick = () => choose('en')
  refresh()
}

function showIntro(container: HTMLElement, draw: (text: typeof intro.ru) => void) {
  function refresh() {
    document.documentElement.lang = language
    document.title = intro[language].title
    draw(intro[language])
  }
  languagePicker(container, refresh)
  refresh()
}

function response(events: GameEvent[], locale: Language, triesLeft?: number) {
  const text = huntText[locale]
  if (events.some(e => e.type === 'pact' && e.status === 'pending')) return text.afterPromise
  if (events.some(e => e.type === 'delegate')) return text.afterHandoff
  const letter = events.find(e => e.type === 'attack')
  if (!letter) return ''
  if (letter.result === 'ok') return messages[locale].ok
  const last = events.some(e => e.type === 'out-of-tries')
  const reason = last ? messages[locale][letter.result] + ' ' + text.exhausted : errorNote(letter.result, locale)
  const trust = events.find(event => event.type === 'trust')
  const delta = trust ? (locale === 'ru' ? 'Доверие Дамира ' : 'Damir’s trust ') + trust.from + ' → ' + trust.to : ''
  const remaining = last || triesLeft === undefined ? '' : (locale === 'ru' ? 'Попыток осталось ' : 'Tries left ') + triesLeft
  return [reason, [delta, remaining].filter(Boolean).join(' · ')].filter(Boolean).join('\n')
}

function stillFrame(name: 'court-04' | 'damir-05' | 'damir-kept' | 'damir-broken') {
  const shot = new Image()
  shot.className = name
  shot.alt = ''
  shot.onerror = () => shot.remove()
  shot.src = import.meta.env.BASE_URL + 'hunt/art/' + name + '.png'
  return shot
}

function usable(shot: HTMLImageElement | null): shot is HTMLImageElement {
  return !!shot && (!shot.complete || shot.naturalWidth > 0)
}

function play(game: ReturnType<typeof openGame>, episodes: Episode[]) {
  const film = filmPlayer(audio)
  const reader = createReader()
  const noteShown = { original: false, replay: false }
  let receiptsShown = false
  let draft: ReturnType<typeof startDesk> | undefined
  const reset = () => {
    draft = undefined
    receiptsShown = false
    noteShown.original = false
    game.reset()
    render()
  }

  // Второе касание может прийти уже в другую сцену, в том числе после закрытия dialog.
  let previous: { touch: boolean; x: number; y: number; at: number; phase: string | undefined; top: number; replacesControls: boolean; inReplay: boolean } | undefined
  document.addEventListener('click', event => {
    const { clientX: x, clientY: y, timeStamp: at } = event
    const touch = event instanceof PointerEvent && event.pointerType === 'touch'
    const phase = document.body.dataset.phase
    const move = event.target instanceof Element && event.target.closest(
      '[data-choice], [data-confirm-dest], [data-next], [data-plead], [data-pact], [data-handoff], [data-send], [data-pattern]')
    // После предъявления документа под указателем может оказаться даже верхняя панель.
    // Защищаем жест по месту его начала. Ручная прокрутка позволяет выбрать другую строку.
    const replacesControls = event.target instanceof Element && Boolean(event.target.closest(
      '#investigate, dialog #back, dialog[data-mode=theory], dialog[data-mode=receipts], '
      + '.afterword-reader, [data-reader-open], .casefall, [data-play-again], [data-return-original], dialog[data-mode=replay]'))
    const redraw = previous?.replacesControls || previous?.phase === 'defense' || previous?.phase === 'dest' || previous?.phase === 'hunt:target3'
    // При смене фазы повтор может открыть и обычный элемент интерфейса, например журнал.
    // На сенсорном экране detail может вырасти до 3 уже на намеренном нажатии.
    const inReplay = document.body.hasAttribute('data-in-replay')
    const switchedCopy = previous && previous.inReplay !== inReplay
    const changedScene = previous && phase !== previous.phase
    const repeat = touch
      ? previous?.touch && (switchedCopy || changedScene || move || (redraw && previous.top === window.scrollY))
        && at - previous.at < 350 && Math.hypot(x - previous.x, y - previous.y) < 12
      : (move || redraw) && event.detail > 1
    if (repeat) {
      event.preventDefault()
      event.stopPropagation()
      // Браузер уже мог перевести фокус на следующую кнопку до события click.
      if (switchedCopy && !inReplay) {
        moment.querySelector<HTMLElement>('[data-play-again]')?.focus({ preventScroll: true })
      } else if (changedScene) {
        const title = after.hidden ? byId('hero') : moment.querySelector('h1')
        title?.focus({ preventScroll: true })
      }
      return
    }
    previous = touch || event.detail ? { touch, x, y, at, phase, top: window.scrollY, replacesControls, inReplay } : undefined
    const target = event.target
    if (!event.isTrusted || !(target instanceof Element) || target.closest('#language, #audio-panel')) return
    if (target.closest('button, summary')) audio.unlock()
    if (target.closest('[data-reader-open], [data-case], [data-inspect][aria-expanded=false], [data-show], .trial-ledger:not([open]) > summary, .trial-charges details:not([open]) > summary')) {
      audio.evidence()
    }
  }, true)
  document.addEventListener('keydown', event => {
    if (event.repeat && event.key === 'Enter' && event.target instanceof HTMLButtonElement) event.preventDefault()
  })

  function render(error?: Record<Language, string>, update?: HuntUpdate, events: GameEvent[] = []) {
    reader.clear()
    film.cancel()
    const { view, revision, status, replay } = game.current()
    const frame = projectScene(view)
    const hunt = frame.hunt
    const arriving = events.some(event => event.type === 'phase' && event.phase === frame.phase)
    function send(action: Action) {
      const result = game.dispatch(action, revision)
      if (!result.accepted) {
        const reason = result.reason === 'invalid-action' ? 'invalid' : 'stale'
        render({ ru: result.message ?? huntText.ru[reason], en: huntText.en[reason] })
        return
      }
      if (draft?.target === 'target2' && !hunt?.pattern && result.view.hunt?.pattern) draft.txid = null
      if (action.type === 'link') {
        const proof = result.events.find(e => e.type === 'link')
        if (proof) {
          render(undefined, { pair: [action.a, action.b], proven: proof.proven })
          return
        }
      }
      if (action.type === 'open' && hunt) {
        const txs = result.view.hunt?.txs ?? []
        const added = txs.length - hunt.txs.length
        if (draft?.target === 'target2') {
          draft.fresh = txs.filter(tx => !hunt.txs.some(old => tx.txid === old.txid)).map(tx => tx.txid)
        }
        render(undefined, { opened: action.address, added })
        return
      }
      render(undefined, undefined, result.events)
    }

    if (!update) closeBook()
    document.body.dataset.phase = frame.phase
    document.body.toggleAttribute('data-in-replay', Boolean(replay))
    audio.scene(frame.phase)
    const turn = frame.phase === 'receive' || frame.phase === 'hunt:target3' || frame.phase === 'dest'
    after.classList.toggle('turning-active', turn)
    byId('chapter-bar').hidden = turn
    stage.hidden = !hunt
    if (!hunt) {
      draft = undefined
      stage.classList.remove('first-look')
    }
    else if (arriving && frame.phase === 'hunt:target1') stage.classList.add('first-look')
    cover.hidden = !frame.preview
    after.hidden = Boolean(hunt || frame.preview)
    moment.replaceChildren()
    if (after.hidden) after.after(notice)
    else moment.before(notice)
    function showWarning(text: typeof intro.ru) {
      warning.textContent = status === 'blocked' || status === 'unavailable' ? text[status] : ''
      warning.hidden = !warning.textContent
    }
    function setSceneLanguage(locale: Language) {
      document.documentElement.lang = locale
      showWarning(intro[locale])
      feedback.textContent = error?.[locale] ?? response(events, locale, hunt?.triesLeft)
    }
    setSceneLanguage(language)
    feedback.hidden = !feedback.textContent

    if (hunt && (frame.target?.id === 'target1' || frame.target?.id === 'target2')) {
      const target = frame.target.id
      if (draft?.target !== target) draft = startDesk(target, hunt)
      const notes = draft
      const matchPair = (picks: readonly string[]) => {
        if (receiptsShown || target !== 'target1' || game.current().revision !== revision) return
        const shot = matchedReceipts(hunt, picks, language)
        if (!shot) return
        receiptsShown = true
        film.play(shot, language)
      }
      const draw = (change?: HuntUpdate) => {
        reader.clear()
        byId('hunt-tools').append(reader.button(frame, language, 'notes'))
        byId('close').before(reader.button(frame, language, 'notes'))
        showHunt(hunt, frame.graph, notes, send, openMenu, audio.evidence, language, matchPair, change)
      }
      function openMenu() {
        const panel = showMenu(language, reset, openMenu)
        languagePicker(panel, () => {
          setSceneLanguage(language)
          draw()
          openMenu()
        })
      }
      draw(update)
      if (!update && !feedback.hidden) byId('investigate').focus({ preventScroll: true })
      return
    }

    if (frame.preview) {
      const { operations } = frame.preview
      if (!cover.querySelector('.court-04')) cover.prepend(stillFrame('court-04'))
      showIntro(byId('intro-card'), text => {
        reader.clear()
        byId('chapter').after(reader.button(frame, language, 'notes'))
        showWarning(text)
        byId('chapter').textContent = text.chapter
        byId('cover-title').textContent = text.title
        byId('start-label').textContent = text.start
        byId('intro-source').textContent = text.source
        byId('operations').replaceChildren(...operations.map((op, i) => {
          const item = document.createElement('span')
          item.dataset.operation = op.id
          item.append(icon('turn-locked'), text.operation(String(i + 1).padStart(2, '0')))
          return item
        }))
      })
      byId('continue').onclick = () => send({ type: 'continue' })
      if (revision) byId('continue').focus({ preventScroll: true })
      return
    }

    function chapter(locale: Language) {
      document.title = chapterName(frame.phase, locale)
      const text = replayText[locale]
      byId('act-name').textContent = replay ? text.copy + '  /  ' + document.title : document.title
      const restart = byId('new-game')
      restart.toggleAttribute('data-return-original', Boolean(replay))
      restart.textContent = replay ? text.back : huntText[locale].restart
      function finish() {
        if (game.returnToEnding(revision)) {
          render()
          moment.querySelector<HTMLElement>('[data-play-again]')?.focus({ preventScroll: true })
        }
      }
      restart.onclick = () => {
        if (!replay) confirmRestart(reset, locale)
        else if (frame.phase === 'end') finish()
        else leaveReplay(locale, finish)
      }
    }

    const proceed = () => send({ type: 'continue' })
    const choose = (option: string) => send({ type: 'choose', option })
    if (turn) {
      const channel = frame.phase === 'dest' || frame.phase === 'hunt:target3' ? windowTurn(frame.phase, send) : null
      const draw = () => {
        document.title = chapterName(frame.phase, language)
        const scene = turning(frame, {
          language, choose, turn: channel, restart: () => confirmRestart(reset, language),
          mountLanguage: panel => languagePicker(panel, () => {
            setSceneLanguage(language)
            draw().openMenu()
          }),
        })
        reader.clear()
        scene.root.querySelector('.turn-tools')?.append(reader.button(frame, language, 'notes'))
        moment.replaceChildren(scene.root)
        return scene
      }
      draw()
    } else {
      const hearing = hearingTurn(view.disputes, send)
      function question(step: Step) {
        if (game.current().revision !== revision) return
        const before = hearing.draft
        hearing.step(step)
        if (hearing.draft.submitted) return
        if (hearing.draft !== before) draw()
        const selector = step.type === 'select' ? '[data-position] h2' : '[data-reply]'
        const focus = moment.querySelector<HTMLElement>(selector)
        focus?.focus({ preventScroll: true })
        const stage = moment.querySelector<HTMLElement>('.hearing-stage')
        if (step.type !== 'select' && stage && stage.offsetHeight <= window.innerHeight) window.scrollTo(0, 0)
        else focus?.scrollIntoView({ block: 'start' })
        if (previous) previous.top = window.scrollY
      }
      const pact = events.find(event => event.type === 'pact')
      const portrait = frame.phase === 'key' ? stillFrame('damir-05') : null
      const reaction = pact && pact.status !== 'pending' ? stillFrame(`damir-${pact.status}`) : null
      let revealed = false
      function reveal(show: boolean) {
        if (game.current().revision !== revision) return
        film.cancel()
        revealed = show
        draw()
        if (show) moment.querySelector('.trial-record')?.classList.add('compare-in')
        moment.querySelector<HTMLElement>('[data-reveal]')?.focus()
        const branch = replay ? 'replay' : 'original'
        if (show && !noteShown[branch]) {
          const shot = incomingNote(projectScene(view, true), language)
          if (shot) {
            noteShown[branch] = true
            film.play(shot, language)
          }
        }
      }
      function draw() {
        setSceneLanguage(language)
        chapter(language)
        const ledger = moment.querySelector<HTMLDetailsElement>('.trial-ledger')
        const scroll = ledger?.open ? ledger.scrollTop : null
        const displayed = revealed ? projectScene(view, true) : frame
        reader.clear()
        byId('chapter-info').append(reader.button(displayed, language, 'notes'))
        const scene = frame.verdict
          ? trial(displayed, reveal, question, proceed, hearing.draft, language)
          : trail(frame, events, choose, language)
        if (frame.phase === 'end') {
          const actions = node('div', 'ending-actions', reader.button(displayed, language, 'epilogue'))
          scene.querySelector('.trial-totals')?.after(actions)
          if (replay) {
            const report = comparison(replay, frame, language)
            if (report) scene.prepend(report)
          } else {
            const saved = status !== 'blocked' && status !== 'unavailable'
            const entry = replayEntry(language, saved, from => {
              if (game.replay(from, revision)) {
                noteShown.replay = false
                render()
              }
            })
            actions.append(entry)
          }
        }
        if (usable(portrait)) scene.prepend(portrait)
        if (usable(reaction)) scene.querySelector('[data-promise]')?.prepend(reaction)
        moment.replaceChildren(scene)
        const file = scene.querySelector<HTMLDetailsElement>('.trial-ledger')
        if (file && scroll !== null) {
          file.open = true
          file.scrollTop = scroll
        }
      }
      languagePicker(byId('chapter-bar'), draw)
      draw()
    }
    if (arriving) moment.firstElementChild?.classList.add('arrive')
    window.scrollTo(0, 0)
    moment.querySelector('h1')?.focus({ preventScroll: true })
    if (arriving && frame.phase === 'dest') film.play({ kind: 'glass' }, language)
    if (arriving && frame.phase === 'court') film.play(pronouncement(frame, episodes, language), language)
  }

  render()
  setupAmbience()
}

function showLoading(failed: boolean) {
  byId('retry').hidden = !failed
  showIntro(byId('loading'), text => {
    byId('load-message').textContent = failed ? text.failed : text.loading
    byId('retry').textContent = text.retry
  })
}

async function start() {
  showLoading(false)
  try {
    const data = await loadData()
    play(openGame(data), publicEpisodes(data))
    byId('loading').hidden = true
  } catch {
    after.hidden = cover.hidden = stage.hidden = true
    showLoading(true)
  }
}
byId('retry').onclick = start
void start()
