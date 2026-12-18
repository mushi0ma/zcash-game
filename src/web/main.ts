import { projectScene, type Action, type AttackResult, type GameEvent } from '../game/engine.ts'
import { loadData } from './data.ts'
import { openGame } from './game-save.ts'
import { setupAmbience } from './hunt/ambience.ts'
import { closeBook, confirmRestart, showHunt, type PairResult } from './hunt/book.ts'

const byId = (id: string) => document.getElementById(id)!
const stage = byId('stage')
const cover = byId('cover')
const feedback = byId('feedback')
const warning = byId('save-status')
const messages: Record<AttackResult, string> = {
  ok: 'Письмо принято.',
  own: 'Получатель узнал собственный адрес.',
  stranger: 'Получатель платил на этот адрес только один раз.',
  amount: 'Сумма отличается от обычной.',
  day: 'В этот день счёта не ждали.',
}

function response(events: GameEvent[]) {
  const letter = events.find(e => e.type === 'attack')
  if (!letter) return ''
  const last = events.some(e => e.type === 'out-of-tries')
  return messages[letter.result] + (last ? ' Попытки закончились.' : '')
}

function play(game: ReturnType<typeof openGame>) {
  const reset = () => {
    game.reset()
    render()
  }

  function render(message = '', pair?: PairResult) {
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
        const change = added ? 'Новых операций · ' + added : 'Новых операций нет.'
        render('Адрес ' + hunt.labels.addresses[action.address] + ' открыт. ' + change)
        return
      }
      render(response(result.events))
    }

    if (!pair) closeBook()
    document.body.dataset.phase = frame.phase
    stage.hidden = !hunt
    cover.hidden = Boolean(hunt)
    warning.textContent = status === 'blocked' ? 'Сохранение не читается. Игра идёт без записи, исходная партия сохранена.' :
      status === 'unavailable' ? 'Не удалось сохранить партию. Не закрывайте вкладку.' : ''
    warning.hidden = !warning.textContent
    feedback.textContent = message
    feedback.hidden = !message

    if (hunt && (frame.target?.id === 'target1' || frame.target?.id === 'target2')) {
      showHunt(hunt, frame.graph, frame.target.id, send, reset, pair)
      if (!pair && message) byId('investigate').focus({ preventScroll: true })
      return
    }

    const intro = frame.preview
    document.title = 'Первая охота'
    byId('chapter').textContent = intro ? 'Пролог  /  Зал суда' : 'Акт I  /  Завершён'
    byId('cover-title').textContent = intro ? 'Первая охота' : 'Охота завершена'
    byId('operations').replaceChildren(...(intro?.operations ?? []).map((op, i) => {
      const item = document.createElement('span')
      item.dataset.operation = op.id
      item.textContent = 'Операция 0' + (i + 1) + ' · Закрыто'
      return item
    }))
    byId('operations').hidden = !intro
    byId('summary').textContent = intro ? '' :
      frame.phase === 'receive' ? 'Впереди выбор адреса для получения средств. Здесь заканчивается первый эпизод.' :
        'Эта партия уже прошла первую охоту. Её дальнейшие события выходят за пределы эпизода.'
    byId('summary').hidden = Boolean(intro)
    byId('continue').hidden = !intro
    byId('new-game').hidden = Boolean(intro)
    byId('continue').onclick = () => send({ type: 'continue' })
    byId('new-game').onclick = () => confirmRestart(reset)
    if (!intro) byId('cover-title').focus({ preventScroll: true })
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
    cover.hidden = stage.hidden = true
    byId('load-message').textContent = 'Не удалось загрузить данные игры.'
    byId('retry').hidden = false
  }
}
byId('retry').onclick = start
void start()
