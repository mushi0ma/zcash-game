import type { SceneView } from '../game/engine.ts'
import { icon, node } from './elements.ts'
import { money } from './hunt/letter.ts'
import { huntText } from './hunt/text.ts'
import type { Language } from './i18n.ts'

type Verdict = NonNullable<SceneView['verdict']>
type Graph = SceneView['graph']
type Draft = { index?: number | null }
type Answer = (index: number | null) => void
const caseLabels = {
  ru: {
    people: new Map([['target1', 'Марат'], ['target2', 'Тимур'], ['player', 'Вы'], ['drop', 'Дроп'], ['accomplice', 'Дамир']]),
    address: 'Адрес', opened: 'Раскрытая операция', sealed: 'Закрытая операция', participant: 'Участник дела',
    mine: 'Ваш счёт', wallet: 'Счёт', unknown: 'Не установлено', title: 'Материалы дела', key: 'По ключу',
    public: 'Открытый платёж', disputed: ' (оспорено)', link: 'Версия', none: 'Нет видимых платежей',
  },
  en: {
    people: new Map([['target1', 'Marat'], ['target2', 'Timur'], ['player', 'You'], ['drop', 'Money mule'], ['accomplice', 'Damir']]),
    address: 'Address', opened: 'Revealed transaction', sealed: 'Shielded transaction', participant: 'Person of interest',
    mine: 'Your account', wallet: 'Account', unknown: 'Unknown', title: 'Case file', key: 'Viewing key',
    public: 'Public payment', disputed: ' (disputed)', link: 'Hypothesis', none: 'No visible payments',
  },
}

// До защиты в публичном деле AQYL два вида заявлений без ID источника.
const claimSources = new Map([['Заявление потерпевшего', 'Victim’s statement'], ['Данные биржи', 'Exchange records']])

function reasonText(reason: Graph['links'][number]['reasons'][number], language: Language) {
  if (language === 'ru') return reason.text
  switch (reason.rule) {
    case 'claim': return claimSources.get(reason.text) ?? reason.text
    case 'common-input': return huntText.en.reason
    case 'amount-match': return 'Similar amounts entered and left the shielded pool'
    case 'viewing-key': return 'Viewing key'
  }
}
const status = { proven: 'Доказано', suspected: 'Подозрение', none: 'Не доказано' }
const response = {
  ok: 'Возражение ослабило улику.',
  weak: 'Возражение почти не повлияло на улику.',
  caught: 'Ключ опроверг ваши слова. Суд увеличил срок.',
}
const plural = new Intl.PluralRules('ru')
function years(n: number) {
  const form = plural.select(n)
  return n + ' ' + (form === 'one' ? 'год' : form === 'few' ? 'года' : 'лет')
}
const pct = (n: number) => Math.round(n * 100) + '%'

function names({ graph, addressNumbers }: SceneView, language: Language = 'ru') {
  const text = caseLabels[language]
  const labels = new Map<string, string>()
  let operation = 0
  for (const entry of graph.nodes) {
    switch (entry.kind) {
      case 'address': labels.set(entry.id, text.address + ' ' + addressNumbers[entry.id]); break
      case 'sealed': labels.set(entry.id, (entry.opened ? text.opened : text.sealed) + ' ' + ++operation); break
      case 'person': labels.set(entry.id, text.people.get(entry.person) ?? text.participant); break
      case 'wallet': labels.set(entry.id, entry.person === 'player' ? text.mine : text.wallet); break
    }
  }
  return (id: string) => labels.get(id) ?? text.unknown
}

type Name = ReturnType<typeof names>

function materials(frame: SceneView, name: Name, onReveal: (show: boolean) => void) {
  const { graph } = frame
  const box = node('section', 'trial-record')
  if (frame.account === 'move') {
    box.append(node('p', 'trial-trust', 'Ключ Дамира открывает только прежний счёт.'))
  }
  if (frame.canReveal) {
    const opened = frame.mode === 'revealed'
    const reveal = node('button', 'trial-key', icon('folder'), opened ? 'Скрыть данные ключа' : 'Сравнить с данными ключа')
    reveal.dataset.reveal = opened ? 'on' : 'off'
    reveal.setAttribute('aria-pressed', String(opened))
    reveal.onclick = () => onReveal(!opened)
    box.append(reveal)
  }
  for (const payment of graph.payments) {
    if (payment.memo) {
      const memo = node('blockquote', '', payment.memo)
      memo.dataset.memo = ''
      box.append(memo)
    }
  }
  box.append(ledger(frame, 'ru', name))
  return box
}

export function ledger(frame: SceneView, language: Language = 'ru', name = names(frame, language)) {
  const text = caseLabels[language]
  const { graph } = frame
  const list = node('details', 'trial-ledger', node('summary', '', text.title))
  const paid = new Set<string>()
  for (const payment of graph.payments) {
    paid.add(payment.from)
    paid.add(payment.to)
    const description = name(payment.from) + ' → ' + name(payment.to)
    const source = payment.source === 'key' ? text.key : text.public
    list.append(node('p', '', description, node('small', '', source + ' · ' + money(payment.value, language))))
  }
  for (const link of graph.links) {
    const reasons = link.reasons.map(r => reasonText(r, language) + (r.disputed ? text.disputed : '')).join(' · ')
    list.append(node('p', '', name(link.a) + ' ↔ ' + name(link.b),
      node('small', '', text.link + ' · ' + pct(link.confidence) + ' · ' + reasons)))
  }
  for (const entry of graph.nodes) {
    if (entry.kind === 'sealed' && !paid.has(entry.id)) list.append(node('p', '', name(entry.id) + ' · ' + text.none))
  }
  return list
}

function charges(verdict: Verdict, graph: Graph, name: Name) {
  const list = node('section', 'trial-charges', node('h2', '', 'Позиция обвинения'))
  for (const charge of verdict.charges) {
    const description = node('span', '', charge.name,
      node('small', '', status[charge.status] + ' · ' + pct(charge.confidence)))
    if (!charge.edges.length) {
      list.append(node('p', '', description))
      continue
    }
    const entry = node('details', '', node('summary', '', description))
    for (const [from, to] of charge.edges) {
      const paid = graph.payments.some(p => p.from === from && p.to === to)
      entry.append(node('p', '', name(from) + (paid ? ' → ' : ' ↔ ') + name(to)))
    }
    list.append(entry)
  }
  return list
}

function defense(frame: SceneView, name: Name, onAnswer: Answer, draft: Draft) {
  const paper = node('section', 'trial-paper', node('h2', '', 'Ваш ответ'),
    node('p', 'trial-explain', 'Можно оспорить одну улику или промолчать.'))
  const plead = node('button', 'trial-submit', 'Подтвердить ответ', icon('arrow'))
  plead.dataset.plead = ''
  plead.disabled = true
  function choice(index: number | null, text: string, detail: string) {
    const number = index === null ? '—' : String(index + 1).padStart(2, '0')
    const label = node('span', '', text)
    if (detail) label.append(node('small', '', detail))
    const option = node('button', 'trial-choice', node('span', 'trial-no', number), label)
    option.dataset.dispute = index === null ? 'silent' : String(index)
    option.setAttribute('aria-pressed', 'false')
    function select() {
      draft.index = index
      paper.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false')
      option.setAttribute('aria-pressed', 'true')
      plead.disabled = false
      plead.replaceChildren(index === null ? 'Подтвердить молчание' : 'Оспорить улику № ' + number, icon('arrow'))
      plead.onclick = () => onAnswer(index)
    }
    option.onclick = select
    paper.append(option)
    if (draft.index === index) select()
  }
  for (const { index, text, pair } of frame.disputes) {
    choice(index, text, pair ? pair.map(name).join(' ↔ ') : 'Связь скрыта в этой версии дела')
  }
  choice(null, 'Промолчать', '')
  paper.append(plead)
  return paper
}

const promiseText = {
  ru: {
    target1: 'Дело Марата',
    target2: 'Дело Тимура',
    pending: 'Вы обещали показать поступления. Подойдёт любой из двух ключей. Отказ нарушит обещание.',
    kept: 'Вы сдержали слово. Показания за это поручение не усилились.',
    broken: 'Вы нарушили обещание. Дамир дал более весомые показания.',
  },
  en: {
    target1: 'Marat’s case',
    target2: 'Timur’s case',
    pending: 'You promised to show Damir incoming payments. Either viewing key will do. Refusing will break your promise.',
    kept: 'You kept your word. This favor didn’t add weight to Damir’s testimony.',
    broken: 'You broke your promise. Damir’s testimony now carries more weight.',
  },
}

export function promiseNote(pact: NonNullable<SceneView['pact']>, language: Language = 'ru') {
  const text = promiseText[language]
  const result = node('p', 'trial-trust', text[pact.target] + ' · ' + text[pact.status])
  result.dataset.promise = pact.status
  return result
}

function lessons(frame: SceneView, baseline: number) {
  const paper = node('section', 'trial-paper', node('h2', '', 'Разбор дела'),
    node('p', '', 'Без возражения при тех же письмах и решениях срок составил бы ' + years(baseline) + '.'))
  if (!frame.lessons.length) {
    paper.append(node('p', 'trial-lesson', 'С этими письмами другие решения не сократили бы этот срок.'))
  } else {
    for (const lesson of frame.lessons) {
      const picks = lesson.decisions.map(d => '«' + d.label + '»').join(' и ')
      const limit = baseline - lesson.yearsSaved
      paper.append(node('p', 'trial-lesson', 'Другой выбор вместо ' + picks + ' мог сократить срок без возражения ',
        node('strong', '', 'до ' + limit + ' г.')))
    }
  }
  return paper
}

export function trial(frame: SceneView, onReveal: (show: boolean) => void, onAnswer: Answer, onContinue: () => void, draft: Draft): HTMLElement {
  const verdict = frame.verdict
  if (!verdict) throw new Error('Для заседания нужны материалы обвинения.')
  const deciding = frame.phase === 'defense'
  const title = node('h1', '', deciding ? 'Защита' : 'Приговор')
  title.tabIndex = -1
  const record = node('div', 'trial-main', title)
  const scene = node('article', 'trial', record)
  if (frame.delegated.length) {
    const victims = frame.delegated.map(v => v === 'target1' ? 'Марат' : 'Тимур')
    const handoff = node('p', 'trial-trust', 'Дела Дамира · ' + victims.join(', ') + '.')
    if (frame.delegated.length > Number(!!frame.pact)) handoff.append(' Поручение без условий усилило его показания.')
    handoff.dataset.delegated = ''
    record.append(handoff)
    if (frame.pact) record.append(promiseNote(frame.pact))
  }
  const name = names(frame)
  if (deciding) {
    record.append(node('p', 'trial-lead', 'Обвинение просит ' + years(verdict.years) + '.'),
      node('p', 'trial-trust', 'Доверие Дамира · ' + frame.trust + ' из 100'))
    scene.append(defense(frame, name, onAnswer, draft))
  } else {
    const term = node('strong', '', years(verdict.years))
    term.dataset.years = String(verdict.years)
    const kept = node('strong', '', money(verdict.money.kept))
    kept.dataset.kept = String(verdict.money.kept)
    record.append(node('div', 'trial-totals', node('p', '', 'Срок', term), node('p', '', 'Осталось', kept)),
      node('p', 'trial-lead', verdict.disputeResult ? response[verdict.disputeResult] : 'Вы не оспаривали улики.'))
    if (verdict.money.found) record.append(node('p', '', 'Деньги нашли и изъяли.'))
    if (frame.phase === 'end' && frame.yearsWithoutDispute !== null && frame.endingText) {
      const line = node('p', 'trial-ending', frame.endingText)
      line.dataset.ending = verdict.ending
      record.append(line)
      scene.append(lessons(frame, frame.yearsWithoutDispute))
    } else if (frame.canContinue) {
      const next = node('button', 'trial-next', 'Разбор дела', icon('arrow'))
      next.dataset.next = ''
      next.onclick = onContinue
      record.append(next)
    }
  }
  const points = charges(verdict, frame.graph, name)
  if (frame.phase === 'court') {
    scene.append(node('section', 'trial-paper', node('h2', '', 'Итог по делу'),
      node('p', '', 'Получено от жертв · ' + money(verdict.money.stolen)),
      node('p', '', 'Выведено · ' + money(verdict.money.out)), points))
  } else {
    record.append(points)
  }
  record.append(materials(frame, name, onReveal))
  return scene
}
