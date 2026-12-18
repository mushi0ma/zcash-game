import type { SceneView } from '../game/engine.ts'
import { icon, node } from './elements.ts'
import { money } from './hunt/letter.ts'
import { lessonLabel, type Language } from './i18n.ts'
import { chargeNames, endings, evidenceLabel, memoTranslations, trialText } from './trial-text.ts'
import { turningText } from './turning-text.ts'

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

function materials(frame: SceneView, name: Name, onReveal: (show: boolean) => void, language: Language) {
  const text = trialText[language]
  const { graph } = frame
  const box = node('section', 'trial-record')
  if (frame.account === 'move') {
    box.append(node('p', 'trial-trust', text.previous))
  }
  if (frame.canReveal) {
    const opened = frame.mode === 'revealed'
    const reveal = node('button', 'trial-key', icon('folder'), opened ? text.hide : text.compare)
    reveal.dataset.reveal = opened ? 'on' : 'off'
    reveal.setAttribute('aria-pressed', String(opened))
    reveal.onclick = () => onReveal(!opened)
    box.append(reveal)
  }
  for (const payment of graph.payments) {
    if (payment.memo) {
      const original = node('span', '', payment.memo)
      original.dataset.memo = ''
      original.lang = 'ru'
      const memo = node('blockquote', '', original)
      const translation = language === 'en' && memoTranslations.get(payment.memo)
      if (translation) {
        const note = node('small', '', 'Translation · ' + translation)
        note.dataset.translation = ''
        memo.append(note)
      }
      box.append(memo)
    }
  }
  box.append(ledger(frame, language, name))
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
    const reasons = link.reasons.map(r => evidenceLabel(r.text, language) + (r.disputed ? text.disputed : '')).join(' · ')
    list.append(node('p', '', name(link.a) + ' ↔ ' + name(link.b),
      node('small', '', text.link + ' · ' + pct(link.confidence) + ' · ' + reasons)))
  }
  for (const entry of graph.nodes) {
    if (entry.kind === 'sealed' && !paid.has(entry.id)) list.append(node('p', '', name(entry.id) + ' · ' + text.none))
  }
  return list
}

function charges(verdict: Verdict, graph: Graph, name: Name, language: Language) {
  const text = trialText[language]
  const list = node('section', 'trial-charges', node('h2', '', text.charges))
  for (const charge of verdict.charges) {
    const description = node('span', '', language === 'en' ? chargeNames[charge.id] : charge.name,
      node('small', '', text.status[charge.status] + ' · ' + pct(charge.confidence)))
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

function defense(frame: SceneView, name: Name, onAnswer: Answer, draft: Draft, language: Language) {
  const copy = trialText[language]
  const paper = node('section', 'trial-paper', node('h2', '', copy.answer),
    node('p', 'trial-explain', copy.explain))
  const plead = node('button', 'trial-submit', copy.submit, icon('arrow'))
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
      plead.replaceChildren(index === null ? copy.confirmSilence : copy.challenge + number, icon('arrow'))
      plead.onclick = () => onAnswer(index)
    }
    option.onclick = select
    paper.append(option)
    if (draft.index === index) select()
  }
  for (const { index, text, pair } of frame.disputes) {
    choice(index, evidenceLabel(text, language), pair ? pair.map(name).join(' ↔ ') : copy.hidden)
  }
  choice(null, copy.silence, '')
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

function lessons(frame: SceneView, baseline: number, language: Language) {
  const text = trialText[language]
  const paper = node('section', 'trial-paper', node('h2', '', text.review),
    node('p', '', text.baseline(baseline)))
  if (!frame.lessons.length) {
    paper.append(node('p', 'trial-lesson', text.empty))
  } else {
    for (const lesson of frame.lessons) {
      const picks = lesson.decisions.map(d => lessonLabel(d, language))
      const limit = baseline - lesson.yearsSaved
      paper.append(node('p', 'trial-lesson', text.alternative(picks),
        node('strong', '', text.limit(limit))))
    }
  }
  return paper
}

export function trial(frame: SceneView, onReveal: (show: boolean) => void, onAnswer: Answer, onContinue: () => void, draft: Draft, language: Language): HTMLElement {
  const text = trialText[language]
  const verdict = frame.verdict
  if (!verdict) throw new Error('Для заседания нужны материалы обвинения.')
  const deciding = frame.phase === 'defense'
  const title = node('h1', '', deciding ? text.defense : text.verdict)
  title.tabIndex = -1
  const record = node('div', 'trial-main', title)
  const scene = node('article', 'trial', record)
  if (frame.delegated.length) {
    const victims = frame.delegated.map(v => caseLabels[language].people.get(v))
    const handoff = node('p', 'trial-trust', text.handoff + victims.join(', ') + '.')
    if (frame.delegated.length > Number(!!frame.pact)) handoff.append(text.testimony)
    handoff.dataset.delegated = ''
    record.append(handoff)
    if (frame.pact) record.append(promiseNote(frame.pact, language))
  }
  const name = names(frame, language)
  if (deciding) {
    record.append(node('p', 'trial-lead', text.demand(verdict.years)),
      node('p', 'trial-trust', turningText[language].trust(frame.trust)))
    scene.append(defense(frame, name, onAnswer, draft, language))
  } else {
    const term = node('strong', '', text.years(verdict.years))
    term.dataset.years = String(verdict.years)
    const kept = node('strong', '', money(verdict.money.kept, language))
    kept.dataset.kept = String(verdict.money.kept)
    record.append(node('div', 'trial-totals', node('p', '', text.term, term), node('p', '', text.kept, kept)),
      node('p', 'trial-lead', verdict.disputeResult ? text.response[verdict.disputeResult] : text.silent))
    if (verdict.money.found) record.append(node('p', '', text.found))
    if (frame.phase === 'end' && frame.yearsWithoutDispute !== null && frame.endingText) {
      const line = node('p', 'trial-ending', language === 'en' ? endings[verdict.ending] : frame.endingText)
      line.dataset.ending = verdict.ending
      record.append(line)
      scene.append(lessons(frame, frame.yearsWithoutDispute, language))
    } else if (frame.canContinue) {
      const next = node('button', 'trial-next', text.review, icon('arrow'))
      next.dataset.next = ''
      next.onclick = onContinue
      record.append(next)
    }
  }
  const points = charges(verdict, frame.graph, name, language)
  if (frame.phase === 'court') {
    scene.append(node('section', 'trial-paper', node('h2', '', text.summary),
      node('p', '', text.stolen + money(verdict.money.stolen, language)),
      node('p', '', text.out + money(verdict.money.out, language)), points))
  } else {
    record.append(points)
  }
  record.append(materials(frame, name, onReveal, language))
  return scene
}
