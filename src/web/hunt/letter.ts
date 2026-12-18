import type { AttackResult, Pitch, SceneView } from '../../game/engine.ts'
import type { Language } from '../i18n.ts'

export const messages: Record<Language, Record<AttackResult, string>> = {
  ru: {
    ok: 'Письмо принято.',
    own: 'Получатель узнал собственный адрес.',
    stranger: 'Получатель платил на этот адрес только один раз.',
    amount: 'Сумма отличается от обычной.',
    day: 'В этот день счёта не ждали.',
  },
  en: {
    ok: 'Email accepted.',
    own: 'The recipient recognized their own address.',
    stranger: 'The recipient has only paid this address once.',
    amount: 'The amount differs from the usual payment.',
    day: 'The recipient wasn’t expecting an invoice that day.',
  },
}

const ru = {
  attempts: 'Попытки',
  hint: 'Точного дня в истории нет. По образцу можно отправить без выбора даты.',
  preview: 'Предпросмотр',
  send: 'Отправить письмо',
  edit: 'Изменить',
  clear: 'Очистить',
  history: 'Уже отправлено',
  from: 'От чьего имени',
  chooseAddress: 'Выберите адрес',
  amount: 'Сумма',
  chooseAmount: 'Выберите сумму',
  day: 'День отправки',
  chooseDay: 'Выберите день',
  duplicate: 'Такое письмо уже отправляли. Измените один из вариантов.',
}

const formText = {
  ru,
  en: {
    attempts: 'Attempts',
    hint: 'The payment history doesn’t give an exact date. Use the payment pattern to send without choosing a date.',
    preview: 'Preview',
    send: 'Send email',
    edit: 'Edit',
    clear: 'Clear',
    history: 'Sent emails',
    from: 'Send as',
    chooseAddress: 'Choose an address',
    amount: 'Amount',
    chooseAmount: 'Choose an amount',
    day: 'Send date',
    chooseDay: 'Choose a date',
    duplicate: 'You’ve already sent this email. Change one of the fields.',
  },
} satisfies Record<Language, typeof ru>

export function money(value: number, language: Language = 'ru'): string {
  return (value / 1e8).toLocaleString(language === 'en' ? 'en-US' : 'ru-RU', { maximumFractionDigits: 8 }) + ' TAZ'
}

const englishDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

export function date(iso: string, language: Language): string {
  return language === 'en' ? englishDate.format(Date.parse(iso)) : iso.split('-').reverse().join('.')
}

export function letter(page: HTMLElement, hunt: NonNullable<SceneView['hunt']>, send: (pitch: Pitch) => void, language: Language): void {
  const text = formText[language]
  const { addresses } = hunt.labels
  const note = document.createElement('p')
  note.className = 'note'
  const tries = document.createElement('b')
  tries.id = 'tries'
  tries.textContent = text.attempts + ' · ' + hunt.triesLeft
  note.append(tries, text.hint)

  const form = document.createElement('form')
  form.autocomplete = 'off'
  form.innerHTML = `
    <div class="fields"></div>
    <output></output>
    <div class="summary" tabindex="-1" hidden></div>
    <div class="letters">
      <button class="primary" type="submit" disabled><svg aria-hidden="true"><use href="#mail"/></svg></button>
      <button class="primary" type="button" data-send hidden><svg aria-hidden="true"><use href="#mail"/></svg></button>
      <button type="button" data-edit hidden></button>
      <button type="reset"></button>
    </div>`
  const fields = form.querySelector<HTMLElement>('.fields')!
  const summary = form.querySelector<HTMLElement>('.summary')!
  const warning = form.querySelector('output')!
  const preview = form.querySelector<HTMLButtonElement>('[type=submit]')!
  const submit = form.querySelector<HTMLButtonElement>('[data-send]')!
  const edit = form.querySelector<HTMLButtonElement>('[data-edit]')!
  preview.prepend(text.preview)
  submit.prepend(text.send)
  edit.textContent = text.edit
  form.querySelector('button[type=reset]')!.textContent = text.clear
  page.append(note, form)

  const history = document.createElement('div')
  if (hunt.tried.length) {
    history.id = 'tried'
    history.className = 'note'
    history.append(text.history)
    for (const pitch of hunt.tried) {
      const row = document.createElement('p')
      row.textContent = [addresses[pitch.as], money(pitch.amount, language), date(pitch.day, language)].join(' · ') + ' — ' + messages[language][pitch.reason]
      history.append(row)
    }
    page.append(history)
  }

  const controls = new Map<HTMLSelectElement, string>()
  function field(name: keyof Pitch, title: string, prompt: string, choices: HTMLOptionElement[]) {
    const label = document.createElement('label')
    const select = document.createElement('select')
    select.name = name
    select.required = true
    const placeholder = new Option(prompt, '', true, true)
    placeholder.disabled = true
    select.append(placeholder, ...choices)
    label.append(title, select)
    fields.append(label)
    controls.set(select, title)
    return select
  }

  const from = field('as', text.from, text.chooseAddress, hunt.payees.map(p => new Option(addresses[p.address])))
  const amount = field('amount', text.amount, text.chooseAmount, hunt.amounts.map(n => new Option(money(n, language), String(n))))
  const day = field('day', text.day, text.chooseDay, hunt.days.map(iso => new Option(date(iso, language), iso)))

  function draft(): Pitch | null {
    warning.textContent = ''
    const payee = hunt.payees.find(p => addresses[p.address] === from.value)
    if (!payee || !amount.value || !day.value) return null
    const pitch = { as: payee.address, amount: Number(amount.value), day: day.value }
    if (hunt.tried.some(p => p.as === pitch.as && p.amount === pitch.amount && p.day === pitch.day)) {
      warning.textContent = text.duplicate
      return null
    }
    return pitch
  }

  function mode(show: boolean) {
    preview.hidden = fields.hidden = history.hidden = show
    summary.hidden = submit.hidden = edit.hidden = !show
    warning.textContent = ''
    summary.replaceChildren()
    if (show) for (const [select, title] of controls) {
      const row = document.createElement('div')
      row.className = 'field'
      const name = document.createElement('span')
      name.textContent = title
      const value = document.createElement('strong')
      value.textContent = select.selectedOptions[0].text
      row.append(name, value)
      summary.append(row)
    }
    page.scrollTop = 0
    const focus = show ? summary : from
    focus.focus({ preventScroll: true })
  }

  form.onchange = () => { preview.disabled = !draft() }
  form.onsubmit = event => {
    event.preventDefault()
    if (preview.hidden) return
    const pitch = draft()
    if (!pitch) return
    mode(true)
    submit.onclick = () => {
      if (submit.hidden || submit.disabled) return
      submit.disabled = true
      send(pitch)
    }
  }
  edit.onclick = () => mode(false)
  form.onreset = () => {
    preview.disabled = true
    mode(false)
  }
}
