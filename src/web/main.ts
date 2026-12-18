import { projectScene, type Action, type GameEvent } from '../game/engine.ts'
import { loadData } from './data.ts'
import { openGame } from './game-save.ts'
import { turning } from './turning.ts'
import { messages } from './hunt/letter.ts'
import { trial } from './trial.ts'
import { trail, chapterName } from './trail.ts'
import { setupAmbience } from './hunt/ambience.ts'
import { closeBook, confirmRestart, showHunt, type HuntUpdate } from './hunt/book.ts'

const byId = (id: string) => document.getElementById(id)!
const stage = byId('stage')
const cover = byId('cover')
const after = byId('after')
const moment = byId('moment')
const notice = byId('notice')
const feedback = byId('feedback')
const warning = byId('save-status')

function response(events: GameEvent[]) {
  if (events.some(e => e.type === 'pact' && e.status === 'pending')) return 'Дамир взял дело. Вы обещали показать поступления.'
  if (events.some(e => e.type === 'delegate')) return 'Дамир берёт дело на себя. Его показания в суде станут весомее.'
  const letter = events.find(e => e.type === 'attack')
  if (!letter) return ''
  const last = events.some(e => e.type === 'out-of-tries')
  if (last) return messages[letter.result] + ' Попытки закончились. Дело завершено, ошибки остались в переписке.'
  return messages[letter.result] + (letter.result === 'ok' ? '' : ' В журнале есть подсказка.')
}

function play(game: ReturnType<typeof openGame>) {
  const reset = () => {
    game.reset()
    render()
  }

  byId('new-game').onclick = () => confirmRestart(reset)

  // Второе касание может прийти уже в другую сцену, в том числе после закрытия dialog.
  let previous: { x: number; y: number; at: number; phase: string | undefined } | undefined
  document.addEventListener('click', event => {
    const { clientX: x, clientY: y, timeStamp: at } = event
    const touch = event instanceof PointerEvent && event.pointerType === 'touch'
    const phase = document.body.dataset.phase
    const move = event.target instanceof Element && event.target.closest(
      '[data-choice], [data-next], [data-plead], [data-pact], [data-handoff], [data-send], [data-pattern]')
    // При смене фазы повтор может открыть и обычный элемент интерфейса, например журнал.
    // На сенсорном экране detail может вырасти до 3 уже на намеренном нажатии.
    const repeat = touch
      ? previous && (phase !== previous.phase || move) && at - previous.at < 350 && Math.hypot(x - previous.x, y - previous.y) < 12
      : move && event.detail > 1
    if (repeat) {
      event.preventDefault()
      event.stopPropagation()
      return
    }
    previous = touch ? { x, y, at, phase } : undefined
  }, true)
  document.addEventListener('keydown', event => {
    if (event.repeat && event.key === 'Enter' && event.target instanceof HTMLButtonElement) event.preventDefault()
  })

  function render(message = '', update?: HuntUpdate, events: GameEvent[] = []) {
    const { view, revision, status } = game.current()
    const frame = projectScene(view)
    const hunt = frame.hunt
    function send(action: Action) {
      const result = game.dispatch(action, revision)
      if (!result.accepted) {
        render(result.message ?? 'Сцена уже изменилась. Повторите действие.')
        return
      }
      if (action.type === 'link') {
        const proof = result.events.find(e => e.type === 'link')
        if (proof) {
          render('', { pair: [action.a, action.b], proven: proof.proven })
          return
        }
      }
      if (action.type === 'open' && hunt) {
        const added = (result.view.hunt?.txs.length ?? 0) - hunt.txs.length
        render('', { opened: action.address, added })
        return
      }
      render(response(result.events), undefined, result.events)
    }

    if (!update) closeBook()
    document.body.dataset.phase = frame.phase
    const turn = frame.phase === 'receive' || frame.phase === 'hunt:target3' || frame.phase === 'dest'
    after.classList.toggle('turning-active', turn)
    byId('chapter-bar').hidden = turn
    stage.hidden = !hunt
    cover.hidden = !frame.preview
    after.hidden = Boolean(hunt || frame.preview)
    moment.replaceChildren()
    if (after.hidden) after.after(notice)
    else moment.before(notice)
    warning.textContent = status === 'blocked' ? 'Сохранение не читается. Игра идёт без записи, исходная партия сохранена.' :
      status === 'unavailable' ? 'Не удалось сохранить партию. Не закрывайте вкладку.' : ''
    warning.hidden = !warning.textContent
    feedback.textContent = message
    feedback.hidden = !message

    if (hunt && (frame.target?.id === 'target1' || frame.target?.id === 'target2')) {
      showHunt(hunt, frame.graph, frame.target.id, send, reset, update)
      if (!update && message) byId('investigate').focus({ preventScroll: true })
      return
    }

    if (frame.preview) {
      document.title = 'Первая охота'
      byId('chapter').textContent = 'Пролог  /  Зал суда'
      byId('cover-title').textContent = 'Первая охота'
      byId('operations').replaceChildren(...frame.preview.operations.map((op, i) => {
        const item = document.createElement('span')
        item.dataset.operation = op.id
        item.textContent = 'Операция 0' + (i + 1) + ' · Закрыто'
        return item
      }))
      byId('continue').onclick = () => send({ type: 'continue' })
      if (revision) byId('continue').focus({ preventScroll: true })
      return
    }

    document.title = chapterName(frame.phase)
    byId('act-name').textContent = document.title
    const proceed = () => send({ type: 'continue' })
    function answer(index: number | null) {
      if (index === null) send({ type: 'dispute', id: null })
      else if (view.disputes[index]) send({ type: 'dispute', id: view.disputes[index].id })
    }
    const draft: { index?: number | null } = {}
    function reveal(show: boolean) {
      if (game.current().revision !== revision) return
      moment.replaceChildren(trial(projectScene(view, show), reveal, answer, proceed, draft))
      moment.querySelector<HTMLElement>('[data-reveal]')?.focus()
    }
    const choose = (option: string) => send({ type: 'choose', option })
    if (turn) moment.replaceChildren(turning(frame, choose, proceed, () => confirmRestart(reset)))
    else if (frame.verdict) moment.replaceChildren(trial(frame, reveal, answer, proceed, draft))
    else moment.replaceChildren(trail(frame, events, choose))
    window.scrollTo(0, 0)
    moment.querySelector('h1')?.focus({ preventScroll: true })
  }

  render()
  setupAmbience()
}

async function start() {
  byId('retry').hidden = true
  byId('load-message').textContent = 'Загрузка…'
  try {
    const data = await loadData()
    play(openGame(data))
    byId('loading').hidden = true
  } catch {
    after.hidden = cover.hidden = stage.hidden = true
    byId('load-message').textContent = 'Не удалось загрузить данные игры.'
    byId('retry').hidden = false
  }
}
byId('retry').onclick = start
void start()
