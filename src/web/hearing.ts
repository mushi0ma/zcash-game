import type { SceneView } from '../game/engine.ts'
import { icon, node } from './elements.ts'
import type { Draft, Step } from './hearing-state.ts'
import { hearingText, subject, testimony } from './hearing-text.ts'
import { money } from './hunt/letter.ts'
import type { Language } from './i18n.ts'
import { chargeNames, evidenceLabel, trialText } from './trial-text.ts'

type Exhibit = SceneView['disputes'][number]
type Act = (step: Step) => void
const number = (index: number) => String(index + 1).padStart(2, '0')

function button(text: string, run: () => void, css = 'hearing-action') {
  const control = node('button', css, text)
  control.onclick = run
  return control
}

function jump(text: string, target: HTMLElement) {
  return button(text, () => {
    target.focus({ preventScroll: true })
    if (target.closest('.hearing-stage')) window.scrollTo(0, 0)
    else target.scrollIntoView({ block: 'start' })
  }, 'hearing-jump')
}

function tab(text: string) {
  const heading = node('h2', '', text)
  heading.tabIndex = -1
  return heading
}

function position(frame: SceneView, draft: Draft, act: Act, language: Language) {
  const t = hearingText[language]
  const text = trialText[language]
  const heading = tab(t.position)
  const position = node('section', 'defense-position', heading)
  position.dataset.position = ''
  let label = text.submit
  if (draft.index === null) {
    position.append(node('p', 'defense-line', t.noAnswer))
    label = text.confirmSilence
  } else if (draft.index !== undefined) {
    const item = frame.disputes[draft.index]
    position.append(node('p', 'defense-reference', number(item.index) + ' · ' + evidenceLabel(item.text, language)))
    if (item.amounts) {
      position.append(node('p', 'defense-counter',
        money(item.amounts.deposit, language) + ' · ' + money(item.amounts.withdrawal, language)))
    }
    position.append(node('p', 'defense-line', t.case[item.kind][0]),
      node('p', 'defense-counter', node('strong', '', t.prosecutor + '  '), t.case[item.kind][1]))
    if (frame.canReveal) position.append(node('p', 'defense-counter', item.kind === 'key' ? t.readOnly : t.reminder))
    label = text.challenge + number(item.index)
  } else {
    position.append(node('p', 'defense-counter', t.empty))
  }
  const submit = button(label, () => act({ type: 'confirm' }), 'trial-submit')
  submit.append(icon('arrow'))
  submit.dataset.plead = ''
  submit.disabled = draft.index === undefined || draft.submitted
  position.append(submit)
  return { position, heading }
}

function exhibits(frame: SceneView, draft: Draft, name: (id: string) => string, act: Act, language: Language) {
  const t = hearingText[language]
  const text = trialText[language]
  const heading = tab(t.sheets)
  const paper = node('section', 'trial-paper exhibits', heading, node('p', 'trial-explain', draft.topic ? t.showHint : t.choose))
  for (const item of frame.disputes) {
    const { index, pair } = item
    const label = evidenceLabel(item.text, language)
    const detail = pair ? pair.map(name).join(' ↔ ') : text.hidden
    const option = node('button', 'trial-choice', node('span', 'trial-no', number(index)),
      node('span', '', label, node('small', '', detail)))
    option.dataset.dispute = String(index)
    option.setAttribute('aria-pressed', String(draft.index === index))
    option.onclick = () => act({ type: 'select', index })
    const row = node('div', 'exhibit', option)
    if (draft.topic) {
      const present = button(t.show, () => act({ type: 'show', index }), 'exhibit-show')
      present.setAttribute('aria-label', [t.show, number(index), label].join(' '))
      present.dataset.show = String(index)
      row.append(present)
    }
    paper.append(row)
  }
  const silent = node('button', 'trial-choice', node('span', 'trial-no', '—'), node('span', '', text.silence))
  silent.dataset.dispute = 'silent'
  silent.setAttribute('aria-pressed', String(draft.index === null))
  silent.onclick = () => act({ type: 'select', index: null })
  paper.append(silent)
  return { heading, paper }
}

function compare(item: Exhibit, language: Language) {
  const t = hearingText[language]
  const box = node('div', 'hearing-document',
    node('p', 'hearing-byline', number(item.index) + ' · ' + evidenceLabel(item.text, language)))
  if (item.amounts) {
    const { deposit, withdrawal } = item.amounts
    box.append(node('div', 'hearing-amounts',
      node('p', '', node('small', '', t.input), money(deposit, language)),
      node('p', '', node('small', '', t.output), money(withdrawal, language))),
    node('p', 'hearing-note', t.gap))
  }
  return box
}

export function hearing(frame: SceneView, name: (id: string) => string, act: Act, draft: Draft, language: Language,
  record: HTMLElement, title: HTMLElement) {
  const t = hearingText[language]
  const { topic, pressed, exhibited } = draft
  const docs = exhibits(frame, draft, name, act, language)
  const answer = position(frame, draft, act, language)
  const stage = node('section', 'hearing-stage')
  const line = node('div', 'hearing-dialogue')
  const reply = node('div', 'hearing-reply')
  reply.tabIndex = -1
  reply.dataset.reply = ''
  const actions = node('div', 'hearing-actions')
  const byline = node('p', 'hearing-byline', t.witness + '  /  ' + t.examination)
  const cue = node('div', 'hearing-cue', title)
  if (frame.verdict) cue.append(node('span', '', trialText[language].demand(frame.verdict.years)))
  line.append(cue, reply, actions)
  if (!topic) {
    reply.append(byline, node('p', 'hearing-quote', t.opening))
    for (const question of ['witness', 'trail'] as const) {
      const ask = button(t.ask[question], () => act({ type: 'ask', topic: question }))
      ask.prepend(icon('arrow'))
      ask.dataset.ask = question
      actions.append(ask)
    }
  } else {
    reply.append(node('p', 'hearing-question', pressed ? t.press[topic] : t.ask[topic]),
      byline, node('p', 'hearing-quote spoken', testimony(frame, topic, pressed, language)))
    const item = exhibited === null ? null : frame.disputes[exhibited]
    if (item) {
      const match = subject[item.kind] === topic
      reply.append(compare(item, language),
        node('p', 'hearing-response', match ? node('strong', '', t.prosecutor + '  ') : '',
          match ? t.case[item.kind][1] : t.wrong[subject[item.kind]]))
      if (match) {
        const place = button(t.place, () => act({ type: 'select', index: item.index }))
        place.prepend(icon('pen'))
        place.dataset.place = ''
        actions.append(place)
      }
    } else if (pressed && topic === 'witness') {
      const letters = frame.disputes.some(entry => entry.kind === 'marat' || entry.kind === 'timur')
      reply.append(node('p', 'hearing-response', node('strong', '', t.prosecutor + '  '), letters ? t.letters : t.limit))
    }
    if (!pressed) {
      const press = button(t.press[topic], () => act({ type: 'press' }))
      press.prepend(icon('arrow'))
      press.dataset.press = ''
      actions.append(press)
    }
    const present = jump(t.find, docs.heading)
    present.className = 'hearing-action'
    present.prepend(icon('folder'))
    actions.append(present)
  }
  const nav = node('div', 'hearing-links')
  if (topic) {
    const back = button(t.back, () => act({ type: 'back' }), 'hearing-jump')
    back.dataset.back = ''
    nav.append(back)
  }
  const pending = draft.index === undefined ? t.prepare : draft.index === null ? t.silent : t.placed + ' · ' + number(draft.index)
  nav.append(jump(pending, draft.index === undefined ? docs.heading : answer.heading), jump(t.notes, record))
  if (draft.index !== null) {
    const quiet = button(trialText[language].silence, () => act({ type: 'select', index: null }), 'hearing-jump')
    quiet.dataset.silence = ''
    nav.append(quiet)
  }
  line.append(nav, node('p', 'hearing-note', t.hint))
  stage.append(line)
  record.tabIndex = -1
  const transcript = node('div', 'hearing-transcript')
  for (const line of ['witness', 'trail'] as const) {
    const depth = draft.notes[line]
    if (!depth) continue
    const notes = node('section', 'hearing-minutes', node('p', '', t.ask[line]), node('p', '', testimony(frame, line, false, language)))
    notes.dataset.testimony = line
    if (depth === 2) notes.append(node('p', '', t.press[line]), node('p', '', testimony(frame, line, true, language)))
    transcript.append(notes)
  }
  record.prepend(tab(t.notes), transcript)
  answer.position.append(node('div', 'hearing-links', jump(t.change, docs.heading), jump(t.return, reply)))
  docs.paper.append(jump(t.return, reply))
  const files = node('div', 'hearing-files', docs.paper, record)
  const end = node('div', 'defense-close', answer.position)
  return node('article', 'trial hearing', stage, files, end)
}

export function ruling(frame: SceneView, language: Language) {
  const verdict = frame.verdict
  const item = frame.challenged
  const t = hearingText[language]
  const box = node('div', 'hearing-ruling')
  if (!verdict || !item) return box
  box.append(node('p', 'trial-trust', t.challenged + ' · ' + number(item.index) + ' · ' + evidenceLabel(item.text, language)))
  if (item.kind === 'witness') box.append(node('p', 'hearing-note', t.reaction))
  const lost = verdict.charges.filter(charge => item.weakened.includes(charge.id))
  if (lost.length) {
    const labels = lost.map(charge => language === 'en' ? chargeNames[charge.id] : charge.name)
    box.append(node('p', '', t.lost + ' · ' + labels.join(', ')))
  } else if (verdict.disputeResult !== 'caught') {
    box.append(node('p', '', t.stood))
  }
  return box
}
