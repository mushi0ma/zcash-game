import type { SceneView } from '../game/engine.ts'
import type { Language } from './i18n.ts'
import type { ReplayFrom, ReplayInfo } from './game-save.ts'
import { icon, node } from './elements.ts'
import { chargeNames, evidenceLabel, trialText } from './trial-text.ts'
import { money } from './hunt/letter.ts'
import { closeBook, sheet } from './hunt/book.ts'

const ru = {
  play: 'Сыграть иначе', title: 'К какому моменту вернуться?',
  saved: 'Игра продолжится в копии. Исходный финал останется в сохранении.',
  unsaved: 'Финал доступен только в этой вкладке. При перезагрузке вы его потеряете.',
  defense: 'Переиграть защиту', defenseHint: 'Те же улики. Допросите Дамира снова или промолчите.',
  key: 'Вернуться к разговору о ключе', keyHint: 'Ответьте Дамиру и заново решите, что делать дальше.',
  back: 'К исходному финалу', discard: 'Завершить повтор?', stay: 'Продолжить повтор',
  lose: 'Решения в копии будут потеряны. Исходная партия останется без изменений.',
  copy: 'Повтор', original: 'Исходная партия', heading: 'Что изменилось',
  same: 'Срок и остаток не изменились.', sameTime: 'Срок не изменился.',
  less: 'Срок сократился на ', more: 'Срок вырос на ',
  access: 'Доступ Дамира', full: 'Полный', incoming: 'Только поступления', refuse: 'Нет доступа',
  account: 'Счёт', move: 'новый', stayAccount: 'прежний',
  cash: 'Вывод', now: 'сразу', later: 'частями', skipped: 'без выбора',
  answer: 'Защита', silent: 'молчание', trust: 'Доверие Дамира',
  sameCase: 'Решения и выводы суда совпали.',
}
const en: typeof ru = {
  play: 'Try another path', title: 'Where do you want to return?',
  saved: 'You’ll play a copy. Your original ending stays saved.',
  unsaved: 'This ending is only available in this tab. Reloading will lose it.',
  defense: 'Replay the defense', defenseHint: 'Same evidence. Question Damir again or stay silent.',
  key: 'Revisit the viewing key', keyHint: 'Answer Damir and make the decisions that follow again.',
  back: 'Back to original ending', discard: 'Leave this replay?', stay: 'Keep playing',
  lose: 'You’ll lose the choices in this replay. Your original game won’t change.',
  copy: 'Replay', original: 'Original game', heading: 'What changed',
  same: 'Same sentence and money left.', sameTime: 'The sentence stayed the same.',
  less: 'Sentence reduced by ', more: 'Sentence increased by ',
  access: 'Damir’s access', full: 'Full', incoming: 'Incoming only', refuse: 'No access',
  account: 'Account', move: 'new', stayAccount: 'original',
  cash: 'Withdrawal', now: 'all at once', later: 'in stages', skipped: 'no choice needed',
  answer: 'Defense', silent: 'silence', trust: 'Damir’s trust',
  sameCase: 'The choices and the court’s findings match.',
}
export const replayText = { ru, en }

export function replayEntry(language: Language, saved: boolean, start: (from: ReplayFrom) => void) {
  const t = replayText[language]
  const play = node('button', 'trial-next replay-entry', t.play, icon('arrow'))
  play.dataset.playAgain = ''
  play.onclick = () => {
    const page = sheet(language, 'replay', t.copy, t.title)
    for (const from of ['defense', 'key'] as const) {
      const option = node('button', 'replay-route', node('span', '', t[from]), icon('go'),
        node('small', '', from === 'defense' ? t.defenseHint : t.keyHint))
      option.dataset.replay = from
      option.onclick = () => { if (option.isConnected) start(from) }
      page.append(option)
    }
    page.append(node('p', 'note', saved ? t.saved : t.unsaved))
  }
  return play
}

export function leaveReplay(language: Language, returnToEnding: () => void) {
  const t = replayText[language]
  const page = sheet(language, 'replay', t.copy, t.discard)
  const stay = node('button', 'minor', t.stay, icon('go'))
  stay.dataset.stayReplay = ''
  stay.onclick = closeBook
  const leave = node('button', 'primary', t.back)
  leave.dataset.confirmReturn = ''
  leave.onclick = () => { if (leave.isConnected) returnToEnding() }
  page.append(node('p', 'lead', t.lose), stay, leave)
}

export function comparison(info: ReplayInfo, current: SceneView, language: Language) {
  const { original, cash } = info
  const before = original?.verdict
  const after = current.verdict
  if (!original || !before || !after || !cash || current.phase !== 'end') return null
  const t = replayText[language]
  const trial = trialText[language]
  const sheet = node('section', 'trial-paper comparison', node('h2', '', t.heading))
  sheet.dataset.comparison = ''
  const totals = node('div', 'replay-totals')
  for (const [name, verdict, field] of [[t.original, before, 'originalYears'], [t.copy, after, 'replayYears']] as const) {
    const years = node('strong', '', trial.years(verdict.years))
    years.dataset[field] = String(verdict.years)
    totals.append(node('div', '', node('span', '', name), years, node('span', '', trial.kept + ' · ' + money(verdict.money.kept, language))))
  }
  const delta = after.years - before.years
  const difference = delta ? (delta < 0 ? t.less : t.more) + trial.years(Math.abs(delta)) + '.'
    : before.money.kept === after.money.kept ? t.same : t.sameTime
  sheet.append(totals, node('p', 'replay-delta', difference))
  const changes = node('div', 'replay-facts')
  function change(label: string, a: string, b: string) {
    if (a === b) return
    changes.append(node('p', '', node('b', '', label), a + ' → ' + b))
  }
  const key = (v: SceneView) => v.access ? t[v.access] : t.skipped
  const account = (v: SceneView) => v.account === 'stay' ? t.stayAccount : v.account === 'move' ? t.move : t.skipped
  const answer = (v: SceneView) => v.challenged
    ? String(v.challenged.index + 1).padStart(2, '0') + ' · ' + evidenceLabel(v.challenged.text, language)
    : t.silent
  change(t.access, key(original), key(current))
  change(t.account, account(original), account(current))
  change(t.cash, cash.original ? t[cash.original] : t.skipped, cash.current ? t[cash.current] : t.skipped)
  change(t.answer, answer(original), answer(current))
  for (const charge of after.charges) {
    const prior = before.charges.find(item => item.id === charge.id)
    if (prior) change(language === 'en' ? chargeNames[charge.id] : charge.name,
      trial.status[prior.status], trial.status[charge.status])
  }
  change(t.trust, String(original.trust), String(current.trust))
  sheet.append(changes.childElementCount ? changes : node('p', 'replay-equal', t.sameCase))
  return sheet
}
