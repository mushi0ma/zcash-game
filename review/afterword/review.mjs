import { endings } from './story.mjs'
import { notes } from './notes.mjs'
const samples = await (await fetch('examples.json')).json()
const byId = id => document.getElementById(id)
const art = name => '../../public/hunt/art/' + name + '.png'
const icon = name => '<svg aria-hidden="true"><use href="#' + name + '"/></svg>'
const num = n => String(n).padStart(2, '0')
const plurals = new Intl.PluralRules('ru')
const year = value => value + ' ' + t(({ one:'год', few:'года', many:'лет' })[plurals.select(value)], value === 1 ? 'year' : 'years')
const money = value => (value / 1e8).toLocaleString(lang, { maximumFractionDigits: 8 }) + ' TAZ'
const t = (ru, en) => lang === 'en' ? en : ru
const words = pair => t(...pair)
let lang = 'ru', section = 'epilogues', index = 0, beat = 0
let courtCase = 'partial'
const bookmark = { epilogues: [0, 0], notes: [0, 0] }
const collection = () => section === 'notes' ? notes : endings

function restore() {
  const url = new URL(location.href)
  lang = url.searchParams.get('lang') === 'en' ? 'en' : 'ru'
  courtCase = url.searchParams.get('case') === 'full' ? 'full' : 'partial'
  const [name, part] = url.hash.slice(1).split('/')
  section = notes.some(n => n.id === name) ? 'notes' : 'epilogues'
  index = Math.max(0, collection().findIndex(e => e.id === name))
  const entry = collection()[index]
  beat = Math.max(0, Math.min((entry.entries || entry.text).length - 1, Number.parseInt(part, 10) - 1 || 0))
  draw()
}

function navigate(group, pos, step = 0, focus) {
  section = group
  index = pos
  beat = step
  const url = new URL(location.href)
  url.hash = collection()[index].id + '/' + (beat + 1)
  url.searchParams.set('lang', lang)
  const item = collection()[index].entries?.[beat]
  if (item && !item.comparison && !item.example && courtCase === 'full') url.searchParams.set('case', 'full')
  else url.searchParams.delete('case')
  history.replaceState(null, '', url)
  draw(focus)
}

function draw(focus) {
  bookmark[section] = [index, beat]
  const notebook = section === 'notes'
  document.documentElement.lang = lang
  document.body.className = notebook ? 'notebook' : 'story'
  byId('brand').textContent = t('Зимняя Астана', 'Winter in Astana')
  byId('sections').ariaLabel = t('Просмотр', 'Preview')
  byId('languages').ariaLabel = t('Язык', 'Language')
  byId('epilogues').querySelector('span').textContent = t('Эпилоги', 'Epilogues')
  byId('notes').querySelector('span').textContent = t('Записки героя', 'Field notes')
  for (const id of ['epilogues', 'notes', 'ru', 'en']) byId(id).setAttribute('aria-pressed', id === section || id === lang)
  if (notebook) showNote(notes[index])
  else showEnding(endings[index])
  document.title = words(collection()[index].title) + ' · ' + t('Просмотр', 'Preview')
  if (focus) document.querySelector(focus)?.focus({ preventScroll: true })
  window.scrollTo({top: 0, behavior: 'instant'})
}

function setArt(name, side, focus, alt, style) {
  const page = byId('page')
  page.className = [side, style, name].join(' ')
  page.style.setProperty('--focus', focus + '%')
  let frame = byId('scene')
  if (!frame) {
    frame = document.createElement('figure')
    frame.id = 'scene'
    page.append(frame, document.createElement('article'))
  }
  const source = art(name)
  let image = frame.querySelector('img')
  if (image?.getAttribute('src') !== source) {
    image = new Image()
    image.src = source
    image.fetchPriority = 'high'
    frame.replaceChildren(image)
  }
  image.alt = alt
  return page.querySelector('article')
}

function showEnding(story) {
  const data = samples.endings[story.id]
  const article = setArt(story.images[beat], story.side[beat], story.focus[beat],
    words(story.alt[beat] || story.alt[0]), story.id + ' shot' + beat)
  const next = index + 1 < endings.length
  const ahead = beat === 0 ? t('Читать дальше','Continue') :
    next ? t('Следующий эпилог','Next epilogue') : t('К запискам героя','Read the field notes')
  article.innerHTML = `
    <div class="eyebrow">${t('После суда','After the trial')} <em>${num(index + 1)} / 04</em></div>
    <h1>${words(story.title)}</h1>
    <div class="facts"><span>${t('Срок','Sentence')} <b>${year(data.years)}</b></span><i></i><span>${t('Осталось','Money left')} <b>${money(data.kept)}</b></span></div>
    <p class="voice" aria-live="polite">${words(story.text[beat])}</p>
    <div class="actions">
      ${beat ? '<button class="back" id="previous" aria-label="' + t('Предыдущий кадр','Previous frame') + '">' + icon('arrow') + '</button>' : ''}
      <button class="forward" id="forward">${ahead} ${icon('arrow')}</button>
      <span class="steps" aria-hidden="true"><i class="${beat ? '' : 'on'}"></i><i class="${beat ? 'on' : ''}"></i></span>
    </div>`
  byId('forward').onclick = () => {
    if (beat === 1 && !next) navigate('notes', 0, 0, '#scene-picker')
    else navigate(section, index + beat, 1 - beat, '#forward')
  }
  if (beat) byId('previous').onclick = () => navigate(section, index, 0, '#forward')
  byId('controls').innerHTML = '<nav class="reel" aria-label="' + t('Четыре концовки','Four endings') + '">' +
    endings.map((e, i) => `<button data-story="${i}" aria-pressed="${i === index}" aria-label="${words(e.title)}">
      <img src="${art(e.images[0])}" style="object-position:${e.focus[0]}% 38%" alt="">
      <span><small>${num(i + 1)}</small>${words(e.short)}</span></button>`).join('') + '</nav>'
  for (const b of document.querySelectorAll('[data-story]')) b.onclick = () => navigate(section, Number(b.dataset.story), 0, '[data-story="' + b.dataset.story + '"]')
}

function details(item) {
  if (item.error) {
    const e = samples.errors[item.error]
    const date = new Date(e.day).toLocaleDateString(lang === 'ru' ? 'ru-RU' : 'en-GB', { day:'numeric', month:'short', timeZone:'UTC' })
    return [e.address + '   ·   ' + date + '   ·   ' + money(e.amount),
      t('Доверие Дамира','Damir’s trust') + ' ' + e.trustBefore + ' → ' + e.trustAfter +
      '   ·   ' + t('Попыток','Tries left') + ' ' + e.attemptsLeft]
  }
  if (item.proof) return [samples.errors.own.links.map(l => l.tx + '   ' + l.inputs.join(' + ')).join('     /     ')]
  if (item.example || item.comparison) {
    const d = samples.endings[item.example || item.comparison]
    return item.example ? [t('Улика №','Evidence ') + num(d.evidence) + '    ·    ' + t('Срок','Sentence') + ' ' + year(d.years),
      (d.found ? t('Деньги изъяли','Money seized') : t('Осталось','Money left') + ' ' + money(d.kept))]
      : [t('Молчание','Silence') + '   ' + year(d.baseline) + '    /    ' + t('Спор','Objection') + '   ' + year(d.years)]
  }
  return [item.mark]
}

// Compare only answers from the same defense. Switching tabs never recalculates a sentence.
function selectScene(pos, focus) {
  const choice = notes[pos].entries.findIndex(e => (e.example || e.comparison) === courtCase)
  navigate('notes', pos, Math.max(0, choice), focus)
}

function showNote(scene) {
  const item = scene.entries[beat]
  courtCase = item.example || item.comparison || courtCase
  const article = setArt(scene.image, scene.side || 'left', scene.focus, '', scene.id.split(':')[0])
  const [mark, result] = details(item)
  const variants = scene.entries.length > 1
  const caption = item.error ? t('Письмо отклонили', 'Email rejected')
    : item.example === 'partial' ? t('Возражение принято','Objection upheld')
    : item.example === 'full' ? t('Поймали на лжи','Caught in a lie')
    : item.comparison === 'full' ? t('Дроп и полный ключ', 'Mule and full viewing key')
    : item.comparison === 'partial' ? t('Биржа и входящие','Exchange and incoming key') : words(item.term)
  article.innerHTML = `
    <div class="eyebrow">${t('Записная книжка','Notebook')} <em>${num(index + 1)} / ${notes.length}</em></div>
    <h1>${words(scene.title)}</h1>
    <p class="goal">${words(scene.goal)}</p>
    ${variants ? '<div class="variants" role="group" aria-label="' + t('Примеры','Examples') + '">' +
      scene.entries.map((v, i) => `<button data-entry="${i}" aria-pressed="${beat === i}">${words(v.term)}</button>`).join('') +
      '</div>' : ''}
    <section class="paper ${item.error ? 'error' : ''}" aria-live="polite">
      <h2>${caption}</h2>
      ${mark ? '<p class="mark">' + mark + '</p>' : ''}
      <p class="writing">${words(item.note)}</p>
      ${result ? '<div class="outcome">' + result + '</div>' : ''}
    </section>`
  for (const b of article.querySelectorAll('[data-entry]')) b.onclick = () => navigate(section,index,Number(b.dataset.entry),'[data-entry="' + b.dataset.entry + '"]')
  byId('controls').innerHTML = `
    <nav class="turns" aria-label="${t('Листать записки','Browse field notes')}">
      <button id="prev-note" aria-label="${t('Назад','Back')}">${icon('arrow')}<span>${t('Назад','Back')}</span></button>
      <label>${icon('list')}<select id="scene-picker" aria-label="${t('Сцена','Scene')}">${notes.map((s,i)=>'<option value="' + i + '" ' + (i === index ? 'selected' : '') + '>' + num(i + 1) + '  ·  ' + words(s.title) + '</option>').join('')}</select></label>
      <button id="next-note"><span>${index === notes.length - 1 ? t('Эпилоги','Epilogues') : t('Дальше','Next')}</span>${icon('arrow')}</button>
    </nav>`
  byId('scene-picker').onchange = e => selectScene(Number(e.target.value), '#scene-picker')
  byId('prev-note').onclick = () => index ? selectScene(index - 1,'#prev-note') : navigate('epilogues',3,1,'#forward')
  byId('next-note').onclick = () => index + 1 < notes.length ? selectScene(index + 1,'#next-note') : navigate('epilogues', endings.findIndex(e => e.id === courtCase),0,'#forward')
}

for (const id of ['ru','en']) byId(id).onclick = () => { lang = id; navigate(section,index,beat) }
for (const group of ['epilogues','notes']) byId(group).onclick = () => navigate(group, ...bookmark[group])
window.addEventListener('hashchange', restore)
window.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.repeat || event.target instanceof HTMLSelectElement) return
  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
  event.preventDefault()
  if (section === 'notes') byId(event.key === 'ArrowRight' ? 'next-note' : 'prev-note').click()
  else if (event.key === 'ArrowRight') byId('forward').click()
  else if (beat) byId('previous').click()
  else if (index) navigate(section, index - 1, 1, '#forward')
})
restore()
