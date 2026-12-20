import type { SceneView } from '../../game/engine.ts'
import { money } from '../hunt/letter.ts'
import type { Language } from '../i18n.ts'
import { trialText } from '../trial-text.ts'
import type { Note } from './notes.ts'

type Verdict = NonNullable<SceneView['verdict']>
type Charge = Verdict['charges'][number]['id']

function list(charges: Charge[], language: Language) {
  const names = language === 'ru' ? {
    fraud1: 'обман Марата', fraud2: 'обман Тимура', laundering: 'отмывание', group: 'сговор',
  } : {
    fraud1: 'defrauding Marat', fraud2: 'defrauding Timur', laundering: 'money laundering', group: 'conspiracy',
  }
  return new Intl.ListFormat(language).format(charges.map(id => names[id]))
}

function ruling(verdict: Verdict, dispute: SceneView['challenged'], language: Language) {
  const ru = language === 'ru'
  if (verdict.caught) return ru
    ? 'Я отрицал связь, которую уже показала выписка. За ложь мне добавили год.'
    : 'I denied a link the statement already showed. That cost me an extra year.'
  if (!dispute) return ru ? 'Я промолчал.' : 'I stayed silent.'
  if (!dispute.weakened.length) return ru
    ? 'Я оспорил улику, но суду хватило доказательств. Ни одно обвинение не отпало.'
    : 'I challenged the evidence, but the court still had enough proof. No charge was dropped.'
  if (dispute.kind === 'amount' && dispute.weakened.length === 1 && dispute.weakened[0] === 'laundering') {
    return ru ? 'Похожие суммы ещё не доказывают, что деньги те же. Отмывание не доказано.'
      : 'Similar amounts didn’t prove it was the same money. The court dropped the laundering charge.'
  }
  const lost = list(dispute.weakened, language)
  return ru ? `После моего возражения суд не смог доказать ${lost}.`
    : `My objection left the court without enough proof of ${lost}.`
}

function remaining(verdict: Verdict, language: Language) {
  const ru = language === 'ru'
  const proven = verdict.charges.filter(c => c.status === 'proven').map(c => c.id)
  if (proven.length === 0) return ru ? 'Ни одного обвинения не доказали.' : 'No charge was proven.'
  if (proven.length === 4) return ru ? 'Все четыре обвинения устояли.' : 'All four charges stood.'
  if (proven.length === 2 && proven.includes('fraud1') && proven.includes('fraud2') && !verdict.caught) {
    return ru ? 'Остались два эпизода мошенничества по два года.' : 'The two fraud counts carried two years each.'
  }
  const upheld = list(proven, language)
  return ru ? `Срок дали за ${upheld}.` : `I was sentenced for ${upheld}.`
}

/** Only the final review includes a comparison with silence, never the draft in defense. */
export function verdictNote(frame: SceneView, language: Language): Note {
  const { verdict, challenged, yearsWithoutDispute } = frame
  if (!verdict || (frame.phase !== 'court' && frame.phase !== 'end')) throw new Error('No ruling to explain.')
  const { years, found, kept, term } = trialText[language]
  const ru = language === 'ru'
  const evidence = challenged ? (ru ? 'Улика № ' : 'Evidence ') + String(challenged.index + 1).padStart(2, '0') + ' · ' : ''
  const actual = years(verdict.years)
  const response = !challenged ? (ru ? 'Молчание' : 'Silence')
    : verdict.caught ? (ru ? 'Поймали на лжи' : 'Caught in a lie')
    : challenged.weakened.length ? (ru ? 'Возражение принято' : 'Objection upheld')
    : (ru ? 'Обвинения устояли' : 'Charges stand')
  const review = frame.phase === 'end' && challenged && yearsWithoutDispute !== null
  const channel = frame.destination === 'exchange' ? (ru ? 'Биржа' : 'Exchange') : (ru ? 'Дроп' : 'Mule')
  const access = frame.access === 'full' ? (ru ? 'полный ключ' : 'full viewing key')
    : frame.access === 'incoming' ? (ru ? 'входящие' : 'incoming only') : (ru ? 'без ключа' : 'no key')
  const title = frame.phase === 'end' && frame.destination && frame.access ? channel + ' · ' + access : response
  const consequence = review && yearsWithoutDispute > verdict.years
    ? (ru ? 'Возражение сократило срок на ' : 'My objection reduced the sentence by ') + years(yearsWithoutDispute - verdict.years) + '.'
    : remaining(verdict, language)
  return {
    title,
    mark: review ? (ru ? 'Молчание ' : 'Silence ') + years(yearsWithoutDispute) + (ru ? ' / Спор ' : ' / Objection ') + actual
      : evidence + term + ' ' + actual,
    text: ruling(verdict, challenged, language) + ' ' + consequence,
    result: verdict.money.found ? found : kept + ' · ' + money(verdict.money.kept, language),
  }
}
