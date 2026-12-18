import type { AttackResult, Pitch, SceneView } from '../../game/engine.ts'

export const messages: Record<AttackResult, string> = {
  ok: 'Письмо принято.',
  own: 'Получатель узнал собственный адрес.',
  stranger: 'Получатель платил на этот адрес только один раз.',
  amount: 'Сумма отличается от обычной.',
  day: 'В этот день счёта не ждали.',
}

export function money(value: number): string {
  return (value / 1e8).toLocaleString('ru-RU', { maximumFractionDigits: 8 }) + ' TAZ'
}

export function date(iso: string): string {
  return iso.split('-').reverse().join('.')
}

export function letter(page: HTMLElement, hunt: NonNullable<SceneView['hunt']>, send: (pitch: Pitch) => void): void {
  const { addresses } = hunt.labels
  const note = document.createElement('p')
  note.className = 'note'
  const tries = document.createElement('b')
  tries.id = 'tries'
  tries.textContent = 'Попытки · ' + hunt.triesLeft
  note.append(tries, 'Точного дня в истории нет. По образцу можно отправить без выбора даты.')

  const form = document.createElement('form')
  form.autocomplete = 'off'
  form.innerHTML = `
    <div class="fields"></div>
    <output></output>
    <div class="summary" tabindex="-1" hidden></div>
    <div class="letters">
      <button class="primary" type="submit" disabled>Предпросмотр<svg aria-hidden="true"><use href="#mail"/></svg></button>
      <button class="primary" type="button" data-send hidden>Отправить письмо<svg aria-hidden="true"><use href="#mail"/></svg></button>
      <button type="button" data-edit hidden>Изменить</button>
      <button type="reset">Очистить</button>
    </div>`
  const fields = form.querySelector<HTMLElement>('.fields')!
  const summary = form.querySelector<HTMLElement>('.summary')!
  const warning = form.querySelector('output')!
  const preview = form.querySelector<HTMLButtonElement>('[type=submit]')!
  const submit = form.querySelector<HTMLButtonElement>('[data-send]')!
  const edit = form.querySelector<HTMLButtonElement>('[data-edit]')!
  page.append(note, form)

  const history = document.createElement('div')
  if (hunt.tried.length) {
    history.id = 'tried'
    history.className = 'note'
    history.append('Уже отправлено')
    for (const pitch of hunt.tried) {
      const row = document.createElement('p')
      row.textContent = [addresses[pitch.as], money(pitch.amount), date(pitch.day)].join(' · ') + ' — ' + messages[pitch.reason]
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

  const from = field('as', 'От чьего имени', 'Выберите адрес', hunt.payees.map(p => new Option(addresses[p.address])))
  const amount = field('amount', 'Сумма', 'Выберите сумму', hunt.amounts.map(n => new Option(money(n), String(n))))
  const day = field('day', 'День отправки', 'Выберите день', hunt.days.map(iso => new Option(date(iso), iso)))

  function draft(): Pitch | null {
    warning.textContent = ''
    const payee = hunt.payees.find(p => addresses[p.address] === from.value)
    if (!payee || !amount.value || !day.value) return null
    const pitch = { as: payee.address, amount: Number(amount.value), day: day.value }
    if (hunt.tried.some(p => p.as === pitch.as && p.amount === pitch.amount && p.day === pitch.day)) {
      warning.textContent = 'Такое письмо уже отправляли. Измените один из вариантов.'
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
