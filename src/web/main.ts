import './app.css'
import { act, newGame, restore, view, type Action, type GameState, type View } from '../game/engine.ts'
import { DECISIONS, type DecisionId } from '../game/content.ts'
import { sceneFrom } from '../game/scenes.ts'
import { loadData } from './data.ts'
import { renderGraph } from './graph-ui.ts'
import type { GraphNode } from '../core/types.ts'
import { createSound } from '../sound/player.ts'

type Lang = 'ru' | 'en'
type TargetKey = 'target1' | 'target2' | 'target3'

const COPY = {
  ru: {
    title: 'Охота', case: 'Дело 01 · городские платежи', targets: 'Цели', network: 'Платёжная сеть',
    networkHelp: 'Исследуй адреса и собирай связи по видимым платежам.', payment: 'Платёж', paymentHelp: 'Сопоставь получателя, сумму и дату.',
    selected: 'Выбрана цель', next: 'Следующая цель', closed: 'Закрытый адрес', address: 'Адрес', sealed: 'Закрытая операция', open: 'Раскрытая операция',
    supplier: 'Поставщик мебели', furniture: 'Мебельный цех', electronics: 'Перепродажа техники', unknown: 'Владелец не установлен',
    available: 'Найденные адреса', noNodes: 'Пока нет видимых платежей. Открой адрес, чтобы продолжить.',
    openAddress: 'Открыть адрес и увидеть платежи', linkMode: 'Связать два адреса', linkHelp: 'Выбери два адреса: отметь, если считаешь, что они принадлежат одному человеку.',
    cancel: 'Отмена', selectedOne: 'Выбран 1 адрес — выбери второй', selectedTwo: 'Выбраны 2 адреса — нажми «Подтвердить связь».', confirmLink: 'Подтвердить связь',
    evidence: 'Выбранное доказательство', chooseAddress: 'Нажми на адрес или платёж на доске.', directions: 'Платёжная операция', relation: 'Вероятная связь', confidence: 'Уверенность',
    attempts: 'Попытки', trust: 'Доверие Дамира', sender: 'От чьего имени', amount: 'Сумма', date: 'Дата', choose: 'Выбери…', send: 'Отправить письмо',
    noPayees: 'Сначала свяжи адреса, чтобы понять, кому платит цель.', hint: 'Платежи цели видны. Сопоставь повторяющегося получателя с суммой и датой.',
    emptyTitle: 'Защита работает', emptySub: 'Публичная сеть не показывает, кто и сколько отправил.', thirdContinue: 'Продолжить',
    progress: 'Охота', of: 'из', language: 'RU · EN', live: 'Сохранённая расшифровка · не live-данные',
    action: 'Действие', continue: 'Дальше', return: 'Продолжить дело',
    prologueTitle: 'Суд. Несколько месяцев назад.', prologueText: 'На экране — цепочка переводов, которую никто не может прочесть. «У нас есть ключ», — говорит прокурор.', start: 'Начать историю',
    linkSuccess: 'Адреса потратили средства вместе. Связь подтверждена.', linkFail: 'Совпадения нет. Эта связь осталась гипотезой.', opened: 'Адрес открыт. На графе появились его платежи.',
    attackOk: 'Письмо сработало. Цель поверила выбранному отправителю.', wrongOwn: 'Ты выбрал собственный адрес цели. Попробуй другую связь.', wrongStranger: 'Этому адресу платили только один раз. Найди постоянного партнёра.', wrongAmount: 'Сумма не совпала.', wrongDay: 'Дата не совпала.', tries: 'Попытки закончились. Игра продолжается.',
    owner: 'Адрес', confidenceWhy: 'Причина связи', notFound: 'Совпадение суммы или времени — игровая улика, а не доказательство личности.',
    thirdBody: 'По этому адресу не видно участников и суммы перевода. Нечего анализировать — цель не раскрывается.',
    courtTitle: 'Защита', courtHelp: 'Выбери улику для оспаривания или продолжи без возражения.', noDispute: 'Не оспаривать', verdict: 'Приговор', years: 'Срок', stolen: 'Украдено', kept: 'Осталось у тебя', ending: 'Конец истории',
    tryAgain: 'Начать заново', connected: 'Связь', unknownActor: 'неизвестный отправитель', confidenceLabel: 'уверенность',
    error: 'Не удалось выполнить действие', act1: 'Акт I · Охота', act2: 'Акт II · Следы', act3: 'Акт III · Суд',
    objective: 'Задача', caseFile: 'Материалы дела', inspectFile: 'Открыть материалы', compose: 'Составить сообщение',
    inspectPayment: 'Платёж изучен', transaction: 'Транзакция', fromAddress: 'Отправитель', toAddress: 'Получатель',
    close: 'Закрыть', zoom: 'Увеличить фото', boardEmptyTitle: 'Данные заканчиваются здесь',
    boardEmptyBody: 'В публичной сети виден сам факт операции. Участники и сумма скрыты. Это ограничение данных, а не поломка расследования.',
    soundOn: 'Звук включён', soundOff: 'Звук выключен', motionOn: 'Анимация включена', motionOff: 'Анимация выключена',
    findings: 'Найдено', investigator: 'AQYL · Аналитик', traceProgress: 'Ход расследования', keyOpened: 'Раскрыто ключом',
    yourTraces: 'Твои следы', evidenceReport: 'Улики дела', noKey: 'Ключ не передан', publicRecord: 'Публичная запись',
    messageFromDamir: 'Дамир · сообщение', review: 'Изучить', selectedEvidence: 'Выбранная улика',
    timeLeft: 'Выводов до задержания', progressNow: 'Связи следствия',
  },
  en: {
    title: 'The Hunt', case: 'Case 01 · city payments', targets: 'Targets', network: 'Payment network',
    networkHelp: 'Explore addresses and connect what the visible payments reveal.', payment: 'Payment', paymentHelp: 'Match the payee, amount, and date.',
    selected: 'Selected target', next: 'Next target', closed: 'Shielded address', address: 'Address', sealed: 'Shielded transaction', open: 'Revealed transaction',
    supplier: 'Furniture supplier', furniture: 'Furniture workshop', electronics: 'Electronics reseller', unknown: 'Owner unknown',
    available: 'Discovered addresses', noNodes: 'No visible payments yet. Open an address to continue.',
    openAddress: 'Open address and reveal payments', linkMode: 'Link two addresses', linkHelp: 'Choose two addresses if you think they belong to the same person.',
    cancel: 'Cancel', selectedOne: '1 address selected — choose another', selectedTwo: '2 addresses selected — confirm the link.', confirmLink: 'Confirm link',
    evidence: 'Selected evidence', chooseAddress: 'Select an address or payment on the board.', directions: 'Payment operation', relation: 'Likely connection', confidence: 'Confidence',
    attempts: 'Attempts', trust: 'Damir’s trust', sender: 'Write as', amount: 'Amount', date: 'Date', choose: 'Choose…', send: 'Send message',
    noPayees: 'Link addresses first to see who the target pays.', hint: 'Payments are visible. Match the recurring payee with an amount and date.',
    emptyTitle: 'Shielded by privacy', emptySub: 'The public network does not reveal who sent what.', thirdContinue: 'Continue',
    progress: 'Hunt', of: 'of', language: 'RU · EN', live: 'Saved disclosures · not live data',
    action: 'Action', continue: 'Continue', return: 'Continue case',
    prologueTitle: 'Court. Several months earlier.', prologueText: 'On the screen: a chain of transfers no one can read. “We have a key,” says the prosecutor.', start: 'Begin story',
    linkSuccess: 'The addresses spent funds together. Connection confirmed.', linkFail: 'No match. This connection remains a theory.', opened: 'Address opened. Its payments have been added to the board.',
    attackOk: 'The message worked. The target trusted the chosen sender.', wrongOwn: 'You picked the target’s own address. Try another connection.', wrongStranger: 'This address was paid only once. Find a recurring partner.', wrongAmount: 'The amount does not match.', wrongDay: 'The date does not match.', tries: 'No attempts left. The story continues.',
    owner: 'Address', confidenceWhy: 'Why it is linked', notFound: 'Amount and timing matches are clues in the game, not proof of identity.',
    thirdBody: 'The address reveals no participants or amount. There is nothing to analyze; this target stays private.',
    courtTitle: 'Defense', courtHelp: 'Choose evidence to challenge, or continue without an objection.', noDispute: 'Do not challenge', verdict: 'Verdict', years: 'Sentence', stolen: 'Stolen', kept: 'You kept', ending: 'The End',
    tryAgain: 'Start over', connected: 'Connection', unknownActor: 'unknown sender', confidenceLabel: 'confidence',
    error: 'Could not complete that action', act1: 'Act I · The Hunt', act2: 'Act II · The Trail', act3: 'Act III · Court',
    objective: 'Objective', caseFile: 'Case file', inspectFile: 'Open case file', compose: 'Compose message',
    inspectPayment: 'Payment examined', transaction: 'Transaction', fromAddress: 'Sender', toAddress: 'Recipient',
    close: 'Close', zoom: 'Zoom photo', boardEmptyTitle: 'The public record ends here',
    boardEmptyBody: 'The public network confirms that a transaction happened. The participants and amount stay shielded. This is a limit of the evidence, not a broken investigation.',
    soundOn: 'Sound on', soundOff: 'Sound off', motionOn: 'Motion on', motionOff: 'Motion off',
    findings: 'Found', investigator: 'AQYL · Analyst', traceProgress: 'Investigation progress', keyOpened: 'Opened by key',
    yourTraces: 'Your traces', evidenceReport: 'Case evidence', noKey: 'No key was shared', publicRecord: 'Public record',
    messageFromDamir: 'Damir · message', review: 'Review', selectedEvidence: 'Selected evidence',
    timeLeft: 'Withdrawals before arrest', progressNow: 'Investigator links',
  },
} as const

const TARGETS: Record<TargetKey, { name: { ru: string; en: string }; image: string; place: { ru: string; en: string }; intro: { ru: string; en: string } }> = {
  target1: { name: { ru: 'Марат', en: 'Marat' }, image: 'marat_base.png', place: { ru: 'Мебельный цех', en: 'Furniture workshop' }, intro: { ru: 'Платит одному поставщику почти каждую неделю.', en: 'Pays the same supplier almost every week.' } },
  target2: { name: { ru: 'Тимур', en: 'Timur' }, image: 'timur_base.png', place: { ru: 'Техника и перепродажа', en: 'Electronics reseller' }, intro: { ru: 'Пользуется несколькими адресами. Часть связей может быть ложной.', en: 'Uses multiple addresses. Some connections may be false.' } },
  target3: { name: { ru: 'Айжан', en: 'Aizhan' }, image: 'aizhan_silhouette.png', place: { ru: 'Владелица бизнеса', en: 'Business owner' }, intro: { ru: 'Её адрес закрыт. По общедоступным данным здесь ничего не узнать.', en: 'Her address is shielded. Public data cannot reveal anything here.' } },
}

const DECISION_EN: Record<string, { question: string; options: Record<string, string> }> = {
  receive: { question: 'Where should the second payment go?', options: { same: 'Same address', fresh: 'New address' } },
  dest: { question: 'How will you cash out?', options: { drop: 'Use a drop', exchange: 'Send to your exchange account' } },
  hide: { question: 'How will you hide the money?', options: { public: 'Public transfer now', together: 'Shield it all at once', separate: 'Shield each amount separately' } },
  key: { question: 'Your accomplice asks for the viewing key.', options: { full: 'Give the full key', incoming: 'Give the incoming-only key', refuse: 'Refuse' } },
  account: { question: 'The key cannot be revoked. Open a new account?', options: { stay: 'Keep the old account', move: 'Move everything to a new one' } },
  cash: { question: 'How will you withdraw?', options: { now: 'All at once', later: 'In smaller amounts over time' } },
}

const simpleEnglish = (value: string, en: boolean) => {
  if (!en) return value
  return ({
    'Продолжить без возражений': 'Continue without an objection',
    'Мошенничество, эпизод 1': 'Fraud, episode 1',
    'Мошенничество, эпизод 2': 'Fraud, episode 2',
    'Отмывание': 'Money laundering',
    'Сговор': 'Conspiracy',
    'Переписка с первой жертвой': 'Messages with the first victim',
    'Переписка со второй жертвой': 'Messages with the second victim',
    'Показания сообщника': 'Accomplice testimony',
    'Показания дропа': 'Drop testimony',
    'Спрятано и выведено почти одинаково': 'Almost the same amount was shielded and withdrawn',
    'Потрачены вместе в одной транзакции': 'Spent together in one transaction',
    'Заявление потерпевшего': 'Victim statement',
    'Данные биржи': 'Exchange records',
    'Ключ передал сам владелец': 'The owner shared the key',
    'Адрес выведен из viewing key': 'Address revealed by viewing key',
    'Операция расшифрована ключом': 'Transaction decrypted by key',
  } as Record<string, string>)[value] ?? value
}

const app = document.querySelector<HTMLElement>('#app')!
const SAVE_KEY = 'zcash-game-save-v1'
const LANG_KEY = 'zcash-game-lang'
const data = await loadData()
let state: GameState = sceneFrom(new URLSearchParams(location.search), data) ?? restore(localStorage.getItem(SAVE_KEY) ?? '') ?? newGame()
let lang: Lang = localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'ru'
let selectedNode: string | null = null
let linkMode = false
let linkPicks: string[] = []
let toast: string | null = null
let selectedPayment: string | null = null
let composeOpen = false
let fileOpen = false
let photoZoom = false
let investigationBoardOpen = false
let reportTab: 'traces' | 'key' = 'traces'
let reportGraphOpen = false
let selectedDispute: string | null = null
let soundEnabled = localStorage.getItem('zcash-game-sound') !== 'off'
let motionEnabled = localStorage.getItem('zcash-game-motion') !== 'off'
let reaction: { image: string; label: string } | null = null
let reactionTimer = 0
let locationOpen = false
let roomSelection: 'board' | 'desk' | 'file' | null = null
let roomWalker = { x: 55, y: 84, facing: 1 }
let roomWalkTimer = 0
const sound = createSound()

const t = (key: keyof typeof COPY.ru) => COPY[lang][key]
const money = (value: number) => `${(value / 100_000_000).toFixed(3)} TAZ`
const short = (value: string) => `${value.slice(0, 8)}…${value.slice(-5)}`
const dateLabel = (iso: string) => new Intl.DateTimeFormat(lang === 'ru' ? 'ru-RU' : 'en-US', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`))
const targetKey = (v: View): TargetKey => v.target?.id ?? 'target1'
const targetName = (v: View) => TARGETS[targetKey(v)].name[lang]
const targetImage = (v: View) => `assets/characters/${TARGETS[targetKey(v)].image}`
const escape = (value: string) => value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!)
const nodeLabels = () => ({ address: t('address'), sealed: t('sealed'), open: t('open'), payment: t('payment'), percent: t('confidence'), person: (name: string) => ({ player: lang === 'ru' ? 'Ты' : 'You', accomplice: lang === 'ru' ? 'Дамир' : 'Damir', target1: 'Марат', target2: 'Тимур', target3: 'Айжан', drop: lang === 'ru' ? 'Дроп' : 'Drop', exchange: lang === 'ru' ? 'Биржа' : 'Exchange' } as Record<string, string>)[name] ?? name })

function graphMarkup(graph: View['graph'], targetAddress = '', name = '') {
  return renderGraph(graph, targetAddress, name, selectedNode, [], nodeLabels(), selectedPayment)
}

function investigationGraph(v: View) {
  return graphMarkup(v.graph)
}

function reportGraph(v: View) {
  if (reportTab === 'key' && !v.revealed) return `<div class="no-key-panel"><span class="shield-emblem">⌑</span><strong>${escape(t('noKey'))}</strong></div>`
  const graph = reportTab === 'key' ? v.revealed! : v.graph
  return `<div class="graph-viewport report-surface">${graphMarkup(graph)}</div>`
}

function progressBars(v: View) {
  if (!v.progress) return ''
  const bars: [string, number][] = [
    [lang === 'ru' ? 'Эпизоды связаны' : 'Episodes linked', v.progress.linked],
    [lang === 'ru' ? 'Деньги прослежены' : 'Funds traced', v.progress.traced],
    [lang === 'ru' ? 'Имя установлено' : 'Identity named', v.progress.named],
  ]
  return `<div class="progress-bars">${bars.map(([label, value]) => `<div class="progress-row"><span>${escape(label)}</span><b>${Math.round(value * 100)}%</b><i><em style="width:${Math.round(value * 100)}%"></em></i></div>`).join('')}</div>`
}

function header(v: View, title: string, art = 'bg_apartment_night.jpg') {
  const stage = v.phase === 'prologue' ? t('act3') : v.phase.startsWith('hunt:') ? t('act1') : ['court', 'defense', 'end'].includes(v.phase) ? t('act3') : t('act2')
  const progress = v.phase.startsWith('hunt:') ? '1' : ['court', 'defense', 'end'].includes(v.phase) ? '3' : '2'
  return `<header class="game-header ${v.hunt ? 'has-location' : ''}" style="--header-art:url('/assets/backgrounds/${art}')">
    <div class="brand-mark" aria-hidden="true">✳</div><div class="heading-wrap"><p class="eyebrow">${escape(stage)}</p><h1>${escape(title)}</h1></div>
    <div class="header-progress"><span>${escape(t('case'))}</span><i><b style="width:${progress === '1' ? '34%' : progress === '2' ? '68%' : '100%'}"></b></i></div>
    ${v.hunt ? `<button class="header-tool location-tool ${locationOpen ? 'is-on' : ''}" data-action="${locationOpen ? 'close-location' : 'open-location'}" aria-label="${escape(locationOpen ? (lang === 'ru' ? 'Вернуться к делу' : 'Return to case') : (lang === 'ru' ? 'Открыть рабочую комнату' : 'Explore the workroom'))}" title="${escape(locationOpen ? (lang === 'ru' ? 'Вернуться к делу' : 'Return to case') : (lang === 'ru' ? 'Открыть рабочую комнату' : 'Explore the workroom'))}">${locationOpen ? '↩' : '⌂'}</button>` : ''}
    <button class="header-tool ${soundEnabled ? 'is-on' : ''}" data-action="sound" aria-label="${escape(soundEnabled ? t('soundOn') : t('soundOff'))}" title="${escape(soundEnabled ? t('soundOn') : t('soundOff'))}">${soundEnabled ? '♫' : '♪̸'}</button>
    <button class="header-tool ${motionEnabled ? 'is-on' : ''}" data-action="motion" aria-label="${escape(motionEnabled ? t('motionOn') : t('motionOff'))}" title="${escape(motionEnabled ? t('motionOn') : t('motionOff'))}">◌</button>
    <button class="language-toggle" data-action="language" aria-label="${escape(t('language'))}">${lang === 'ru' ? 'RU · EN' : 'EN · RU'}</button>
  </header>`
}

function render() {
  const v = view(state, data)
  app.className = `app-root ${motionEnabled ? '' : 'motion-off'}`
  sound.ambience(v.observer)
  app.innerHTML = `<section class="game-frame scene-${escape(v.phase.replace(':', '-'))}">${header(v, pageTitle(v))}<div class="game-content">${locationOpen && v.hunt ? locationScreen(v) : body(v)}</div>${overlays(v)}${reaction ? `<div class="character-reaction" role="status"><img src="/assets/characters/${escape(reaction.image)}" alt=""/><span>${escape(reaction.label)}</span></div>` : ''}${toast ? `<div class="toast" role="status">${escape(toast)}</div>` : ''}</section>`
  bind(v)
}

window.addEventListener('keydown', (event) => {
  if (locationOpen) {
    const key = event.key.toLowerCase()
    const dx = key === 'arrowleft' || key === 'a' ? -1 : key === 'arrowright' || key === 'd' ? 1 : 0
    const dy = key === 'arrowup' || key === 'w' ? -1 : key === 'arrowdown' || key === 's' ? 1 : 0
    if (dx || dy) {
      event.preventDefault()
      moveRoomWalker(roomWalker.x + dx * 1.7, roomWalker.y + dy * 1.3)
    }
  }
  if (event.key !== 'Escape') return
  if (locationOpen || fileOpen || composeOpen || investigationBoardOpen || reportGraphOpen || linkMode) {
    locationOpen = false
    fileOpen = composeOpen = investigationBoardOpen = reportGraphOpen = false
    linkMode = false
    linkPicks = []
    render()
  }
})

function overlays(v: View) {
  if (fileOpen && v.target) {
    const meta = TARGETS[targetKey(v)]
    return `<div class="modal-backdrop" role="presentation"><section class="evidence-modal" role="dialog" aria-modal="true" aria-labelledby="file-title"><button class="modal-close" data-action="close-file" aria-label="${escape(t('close'))}">×</button><div class="file-zoom-wrap ${photoZoom ? 'zoomed' : ''}"><button class="photo-zoom-toggle" data-action="zoom-photo" aria-label="${escape(t('zoom'))}"><img src="/assets/characters/${meta.image}" alt="${escape(meta.name[lang])}" /></button></div><div class="evidence-modal-copy"><span class="panel-kicker">${escape(t('caseFile'))}</span><h2 id="file-title">${escape(meta.place[lang])}</h2><p>${escape(meta.intro[lang])}</p><button class="small-button" data-action="zoom-photo">${escape(t('zoom'))}</button></div></section></div>`
  }
  if (composeOpen && v.hunt) return `<div class="modal-backdrop" role="presentation"><section class="compose-modal" role="dialog" aria-modal="true" aria-labelledby="compose-title"><button class="modal-close" data-action="close-compose" aria-label="${escape(t('close'))}">×</button><span class="panel-kicker">${escape(t('act1'))}</span><h2 id="compose-title">${escape(t('compose'))}</h2>${pitchForm(v.hunt)}</section></div>`
  if (investigationBoardOpen && v.progress) return `<div class="modal-backdrop" role="presentation"><section class="report-modal" role="dialog" aria-modal="true" aria-labelledby="investigation-title"><button class="modal-close" data-action="close-investigation" aria-label="${escape(t('close'))}">×</button><span class="panel-kicker">${escape(t('investigator'))}</span><h2 id="investigation-title">${escape(t('traceProgress'))}</h2><div class="report-graph">${investigationGraph(v)}</div><div class="investigation-key">${progressBars(v)}</div></section></div>`
  if (reportGraphOpen && (v.phase === 'end' || v.phase === 'court')) return `<div class="modal-backdrop" role="presentation"><section class="report-modal" role="dialog" aria-modal="true" aria-labelledby="report-graph-title"><button class="modal-close" data-action="close-report" aria-label="${escape(t('close'))}">×</button><span class="panel-kicker">${escape(t('evidenceReport'))}</span><h2 id="report-graph-title">${escape(reportTab === 'key' ? t('keyOpened') : t('publicRecord'))}</h2><div class="report-graph">${reportGraph(v)}</div><div class="report-tabs"><button class="small-button ${reportTab === 'traces' ? 'active' : ''}" data-report-tab="traces">${escape(t('yourTraces'))}</button><button class="small-button ${reportTab === 'key' ? 'active' : ''}" data-report-tab="key" ${!v.revealed ? 'disabled' : ''}>${escape(t('keyOpened'))}</button></div></section></div>`
  return ''
}

function pageTitle(v: View) {
  if (v.phase === 'prologue') return lang === 'ru' ? 'Пролог' : 'Prologue'
  if (v.phase.startsWith('hunt:')) return t('title')
  if (v.decision) return lang === 'ru' ? 'Следы' : 'The Trail'
  if (v.phase === 'defense') return t('courtTitle')
  if (v.phase === 'court') return t('verdict')
  if (v.phase === 'end') return t('ending')
  return t('title')
}

function body(v: View): string {
  if (v.phase === 'prologue') return prologue()
  if (v.phase === 'hunt:target3') return thirdTarget(v)
  if (v.hunt && v.target) return huntScreen(v)
  if (v.decision) return decisionScreen(v)
  if (v.phase === 'defense') return defenseScreen(v)
  if (v.phase === 'court') return verdictScreen(v, false)
  if (v.phase === 'end') return verdictScreen(v, true)
  return `<div class="loading-card">${escape(t('error'))}</div>`
}

function roomInspector(v: View, selected: 'board' | 'desk' | 'file' | null) {
  if (!selected) return `<span class="panel-kicker">${escape(lang === 'ru' ? 'РАБОЧАЯ КОМНАТА' : 'WORKROOM')}</span><strong>${escape(lang === 'ru' ? 'Осмотрись вокруг' : 'Look around')}</strong><p>${escape(lang === 'ru' ? 'Выбери точку интереса или пройдись по свободному проходу.' : 'Choose a point of interest or walk through the clear floor area.')}</p><span class="room-controls-hint">${escape(lang === 'ru' ? 'WASD / стрелки — пройтись' : 'WASD / arrows — walk')}</span>`
  const copy = selected === 'board'
    ? { title: lang === 'ru' ? 'Доска связей' : 'Evidence board', body: lang === 'ru' ? 'Здесь собраны открытые адреса, платежи и проверяемые совпадения.' : 'Public addresses, payments and potential matches are gathered here.', action: lang === 'ru' ? 'Вернуться к сети платежей' : 'Return to payment network' }
    : selected === 'desk'
      ? { title: lang === 'ru' ? 'Рабочее место' : 'Workstation', body: lang === 'ru' ? 'Сопоставь получателя, сумму и дату по уже найденным открытым платежам.' : 'Match a recipient, amount and date from the public payments you found.', action: lang === 'ru' ? 'Составить сообщение' : 'Compose message' }
      : { title: lang === 'ru' ? 'Материалы дела' : 'Case file', body: TARGETS[targetKey(v)].intro[lang], action: lang === 'ru' ? 'Открыть папку цели' : 'Open target file' }
  const unavailable = selected === 'desk' && !v.hunt?.payees.length
  return `<span class="panel-kicker">${escape(lang === 'ru' ? 'ТОЧКА ИНТЕРЕСА' : 'POINT OF INTEREST')}</span><strong>${escape(copy.title)}</strong><p>${escape(copy.body)}</p><button class="primary-button room-continue" data-room-action="activate" ${unavailable ? 'disabled' : ''}>${escape(unavailable ? (lang === 'ru' ? 'Сначала изучи адреса' : 'Inspect addresses first') : copy.action)}<span aria-hidden="true">→</span></button>`
}

function locationScreen(v: View) {
  const target = TARGETS[targetKey(v)]
  return `<section class="location-scene scene-enter" aria-label="${escape(lang === 'ru' ? 'Исследовательское бюро' : 'Investigation bureau')}">
    <div class="location-room" id="location-room" role="application" tabindex="-1" aria-label="${escape(lang === 'ru' ? 'Рабочая комната. Нажми на свободный пол или выбери точку интереса.' : 'Workroom. Click the clear floor or choose a point of interest.')}">
      <div class="room-vignette" aria-hidden="true"></div>
      <div class="room-heading"><span class="panel-kicker">${escape(lang === 'ru' ? 'АСТАНА · ЗИМНЯЯ НОЧЬ' : 'ASTANA · WINTER NIGHT')}</span><h2>${escape(lang === 'ru' ? 'Рабочая комната' : 'Workroom')}</h2><p>${escape(lang === 'ru' ? `Дело ${target.name.ru}` : `Case ${target.name.en}`)}</p></div>
      <button class="room-hotspot hotspot-board" data-room-point="board"><span class="hotspot-dot"></span><span>${escape(lang === 'ru' ? 'Доска связей' : 'Evidence board')}</span></button>
      <button class="room-hotspot hotspot-desk" data-room-point="desk"><span class="hotspot-dot"></span><span>${escape(lang === 'ru' ? 'Рабочее место' : 'Workstation')}</span></button>
      <button class="room-hotspot hotspot-file" data-room-point="file"><span class="hotspot-dot"></span><span>${escape(lang === 'ru' ? 'Папка дела' : 'Case file')}</span></button>
      <div class="location-walker ${motionEnabled ? '' : 'motion-off'}" style="--walker-x:${roomWalker.x}%;--walker-y:${roomWalker.y}%;--walker-facing:${roomWalker.facing};" aria-hidden="true"><span class="walker-shadow"></span><span class="walker-sprite"></span></div>
      <aside class="room-inspector" aria-live="polite">${roomInspector(v, roomSelection)}</aside>
      <div class="room-footnote">${escape(lang === 'ru' ? 'Кликни по свободному полу, чтобы пройтись' : 'Click clear floor to walk')}</div>
    </div>
  </section>`
}

function moveRoomWalker(x: number, y: number) {
  roomWalker = { x: Math.max(27, Math.min(68, x)), y: Math.max(65, Math.min(91, y)), facing: x < roomWalker.x ? -1 : 1 }
  const walker = app.querySelector<HTMLElement>('.location-walker')
  if (!walker) return
  walker.style.setProperty('--walker-x', `${roomWalker.x}%`)
  walker.style.setProperty('--walker-y', `${roomWalker.y}%`)
  walker.style.setProperty('--walker-facing', String(roomWalker.facing))
  walker.classList.add('is-walking')
  window.clearTimeout(roomWalkTimer)
  roomWalkTimer = window.setTimeout(() => walker.classList.remove('is-walking'), 520)
}

function prologue() {
  const p = 'prosecutor_base.png'
  return `<section class="vn-scene prologue-vn" style="--scene-bg:url('/assets/backgrounds/bg_courtroom.jpg')"><div class="vn-light"></div><div class="prologue-evidence" aria-label="${escape(t('sealed'))}"><span>????</span><i></i><span>????</span><i></i><span>????</span></div><div class="vn-character prosecutor-character"><img src="/assets/characters/${p}" alt="${escape(lang === 'ru' ? 'Прокурор Серикова' : 'Prosecutor Serikova')}" /></div><section class="vn-dialog"><div class="dialog-speaker"><span class="speaker-mark"></span><strong>${escape(lang === 'ru' ? 'Прокурор' : 'Prosecutor')}</strong><span>${escape(lang === 'ru' ? 'Суд · Астана' : 'Court · Astana')}</span></div><h2>${escape(t('prologueTitle'))}</h2><p>${escape(t('prologueText'))}</p><button class="primary-button" data-action="continue">${escape(t('start'))}<span aria-hidden="true">→</span></button></section><div class="scene-number">01 / 06</div></section>`
}

function targetCards(v: View) {
  const current = v.target?.id
  const currentIndex = current ? Number(current.slice(-1)) : 0
  return (Object.keys(TARGETS) as TargetKey[]).map((key, index) => {
    const meta = TARGETS[key]
    const active = key === current
    const done = index + 1 < currentIndex || (key === 'target3' && v.phase !== 'hunt:target3' && v.phase !== 'prologue')
    return `<article class="target-card ${active ? 'active' : ''} ${done ? 'complete' : ''}">
      <div class="target-photo"><img src="/assets/characters/${meta.image}" alt="${escape(meta.name[lang])}" /></div>
      <div class="target-info"><h3>${escape(meta.name[lang])}</h3><span>${escape(active ? t('selected') : done ? (lang === 'ru' ? 'Изучена' : 'Reviewed') : t('next'))}</span></div>
      ${active ? '<span class="target-status" aria-hidden="true">•</span>' : ''}
    </article>`
  }).join('')
}

function huntScreen(v: View) {
  const h = v.hunt!
  const key = targetKey(v)
  const meta = TARGETS[key]
  const graph = v.graph
  const selected = graph.nodes.find((node) => node.id === selectedNode)
  const selectedAddress = selected?.kind === 'address' ? selected.address : null
  const canOpen = !!selectedAddress && !h.opened.includes(selectedAddress)
  const nameLabels = { address: t('address'), sealed: t('sealed'), open: t('open'), payment: t('payment'), percent: t('confidence') }
  const graphSvg = renderGraph(graph, v.target!.address, targetName(v), selectedNode, linkPicks, nameLabels, selectedPayment)
  const triesLeft = h.triesLeft
  const attemptDots = Array.from({ length: 3 }, (_, index) => `<i class="attempt-dot ${index >= 3 - triesLeft ? 'available' : 'spent'}"></i>`).join('')
  const openedCount = h.opened.length
  const payment = h.txs.find((tx) => tx.txid === selectedPayment)
  const selectedTitle = selected?.kind === 'address'
    ? (selected.address === v.target!.address ? targetName(v) : `${t('address')} ${short(selected.address)}`)
    : selected?.kind === 'sealed' ? (selected.opened ? t('open') : t('sealed'))
      : selected?.kind === 'wallet' ? t('open') : selected?.kind === 'person' ? selected.person : ''
  const selectedDescription = selected?.kind === 'address' && selected.shielded
    ? t('emptySub')
    : selected?.kind === 'address'
      ? (h.opened.includes(selected.address)
        ? `${h.txs.filter((tx) => tx.from.includes(selected.address) || tx.to.some((to) => to.address === selected.address)).length} ${lang === 'ru' ? 'операций в открытых данных' : 'operations in public data'}`
        : (lang === 'ru' ? 'Адрес виден. Открой его, чтобы изучить платежи.' : 'Address discovered. Open it to inspect payments.'))
      : t('notFound')
  const detail = selected
    ? `<div class="detail-name">${escape(selectedTitle)}</div><p>${escape(selectedDescription)}</p>`
    : payment
      ? `<div class="detail-name">${escape(t('transaction'))} · ${escape(short(payment.txid))}</div><p>${escape(`${money(payment.to.reduce((sum, item) => sum + item.value, 0))} · ${dateLabel(new Date(payment.at * 1000).toISOString().slice(0, 10))}`)} <span class="payment-pair">${escape(short(payment.from[0] ?? ''))} → ${escape(short(payment.to[0]?.address ?? ''))}</span></p>`
      : `<div class="detail-name">${escape(t('chooseAddress'))}</div><p>${escape(t('hint'))}</p>`
  const composerButton = h.payees.length
    ? `<button class="primary-button compact-primary" data-action="compose">${escape(t('compose'))}<span aria-hidden="true">↗</span></button>`
    : `<button class="primary-button compact-primary" disabled>${escape(t('compose'))}<span aria-hidden="true">↗</span></button>`
  const linkControls = linkMode
    ? `<div class="link-instruction"><span>${escape(linkPicks.length ? (linkPicks.length === 1 ? t('selectedOne') : t('selectedTwo')) : t('linkHelp'))}</span><button class="small-button confirm-link" data-action="confirm-link" ${linkPicks.length !== 2 ? 'disabled' : ''}>${escape(t('confirmLink'))}</button><button class="plain-button" data-action="cancel-link">${escape(t('cancel'))}</button></div>`
    : `<button class="secondary-button" data-action="link-mode">${escape(t('linkMode'))}</button>`
  return `<div class="hunt-layout hunt-scene scene-enter">
    <aside class="side-panel target-panel"><div class="panel-heading"><div><span class="panel-kicker">${escape(t('progress'))} 01</span><h2>${escape(t('targets'))}</h2></div><span class="case-count">${key.slice(-1)}/3</span></div>
      <div class="target-list">${targetCards(v)}</div>
      <button class="target-file file-trigger" data-action="casefile" aria-label="${escape(t('inspectFile'))}"><span class="file-image"><img src="/assets/characters/${meta.image}" alt=""/><span class="file-pin"></span></span><span class="file-text"><span class="panel-kicker">${escape(t('caseFile'))} · ${escape(t('review'))}</span><strong>${escape(meta.place[lang])}</strong><span class="file-description">${escape(meta.intro[lang])}</span></span></button>
      <div class="side-foot"><span class="signal-dot"></span><span>${escape(lang === 'ru' ? 'Открытые данные' : 'Public data')}</span></div>
    </aside>

    <section class="side-panel graph-panel"><div class="board-header"><div><span class="panel-kicker">${escape(lang === 'ru' ? 'МАТЕРИАЛЫ ДЕЛА' : 'CASE MATERIALS')}</span><h2>${escape(t('network'))}</h2><p>${escape(t('networkHelp'))}</p></div><div class="board-status"><span class="status-pulse"></span><span>${escape(data.live ? (lang === 'ru' ? 'Тестовая сеть · live' : 'Test network · live') : t('live'))}</span><b>${openedCount} ${escape(t('findings').toLowerCase())}</b></div></div>
      <div class="graph-legend"><span><i class="legend-solid"></i>${escape(lang === 'ru' ? 'Платёж' : 'Payment')}</span><span><i class="legend-dash"></i>${escape(t('relation'))}</span><span class="legend-hint">${escape(lang === 'ru' ? 'Нажми на узел или платёж, чтобы изучить' : 'Select a node or payment to inspect')}</span></div>
      <div class="graph-viewport board-surface">${graph.nodes.length ? graphSvg : `<div class="empty-graph"><span class="empty-sigil">⌁</span><strong>${escape(t('noNodes'))}</strong></div>`}<div class="board-corner" aria-hidden="true">${escape(t('case'))}</div></div>
      <div class="evidence-inspector"><div class="selection-detail">${detail}</div><div class="payment-rack" aria-label="${escape(t('payment'))}">${h.txs.slice(0, 6).map((tx) => `<button class="payment-chip ${selectedPayment === tx.txid ? 'selected' : ''}" data-payment="${escape(tx.txid)}"><strong>${escape(money(tx.to.reduce((sum, item) => sum + item.value, 0)))}</strong><span>${escape(dateLabel(new Date(tx.at * 1000).toISOString().slice(0, 10)))}</span></button>`).join('')}</div></div>
    </section>

    <section class="side-panel hunt-taskbar"><div class="task-brief"><span class="panel-kicker">${escape(t('objective'))}</span><strong>${escape(t('paymentHelp'))}</strong><p>${escape(h.payees.length ? t('hint') : t('noPayees'))}</p></div><div class="task-meter"><span class="panel-kicker">${escape(t('attempts'))}</span><div class="attempt-row">${attemptDots}<b>${triesLeft}/3</b></div><span class="trust-line">${escape(t('trust'))} <b>${v.trust}%</b></span></div><div class="task-controls">${linkControls}<button class="secondary-button open-address task-open" data-action="open-address" ${!canOpen ? 'disabled' : ''}>${escape(t('openAddress'))}<span aria-hidden="true">↗</span></button>${composerButton}</div></section>
  </div>`
}

function pitchForm(h: NonNullable<View['hunt']>) {
  const payeeOptions = h.payees.map((payee) => `<option value="${escape(payee.address)}">${escape(`${t('address')} ${short(payee.address)}`)}</option>`).join('')
  const amountOptions = h.amounts.map((amount) => `<option value="${amount}">${escape(money(amount))}</option>`).join('')
  const dayOptions = h.days.map((day) => `<option value="${escape(day)}">${escape(dateLabel(day))}</option>`).join('')
  return `<p class="action-hint">${escape(t('paymentHelp'))}</p><form id="pitch-form" class="pitch-form"><label>${escape(t('sender'))}<select name="as" required ${h.payees.length ? '' : 'disabled'}><option value="">${escape(h.payees.length ? t('choose') : t('noPayees'))}</option>${payeeOptions}</select></label><div class="two-fields"><label>${escape(t('amount'))}<select name="amount" required ${h.amounts.length ? '' : 'disabled'}><option value="">${escape(t('choose'))}</option>${amountOptions}</select></label><label>${escape(t('date'))}<select name="day" required ${h.days.length ? '' : 'disabled'}><option value="">${escape(t('choose'))}</option>${dayOptions}</select></label></div><button class="primary-button pitch-button" type="submit" ${!h.payees.length || !h.amounts.length || !h.days.length || h.triesLeft === 0 ? 'disabled' : ''}>${escape(t('send'))}<span aria-hidden="true">→</span></button></form>`
}

function thirdTarget(v: View) {
  const meta = TARGETS.target3
  return `<div class="third-layout"><aside class="side-panel target-panel"><div class="panel-heading"><div><span class="panel-kicker">${escape(t('progress'))} 01</span><h2>${escape(t('targets'))}</h2></div><span class="case-count">3/3</span></div><div class="target-list">${targetCards(v)}</div><button class="target-file file-trigger" data-action="casefile" aria-label="${escape(t('inspectFile'))}"><span class="file-image"><img src="/assets/characters/aizhan_silhouette.png" alt=""/></span><span class="file-text"><span class="panel-kicker">${escape(t('caseFile'))} · ${escape(t('review'))}</span><strong>${escape(meta.place[lang])}</strong><span class="file-description">${escape(meta.intro[lang])}</span></span></button></aside>
    <section class="privacy-scene shielded-scene" style="--scene-art:url('/assets/backgrounds/bg_bureau.jpg')"><div class="privacy-card"><span class="panel-kicker">${escape(lang === 'ru' ? 'ЦЕЛЬ 03 · ЗАКРЫТЫЙ АДРЕС' : 'TARGET 03 · SHIELDED ADDRESS')}</span><h2>${escape(t('boardEmptyTitle'))}</h2><p>${escape(t('boardEmptyBody'))}</p><div class="shielded-record"><div><span>${escape(lang === 'ru' ? 'Участники' : 'Participants')}</span><strong>????</strong></div><i></i><div><span>${escape(t('amount'))}</span><strong>????</strong></div></div><p class="privacy-note">${escape(meta.intro[lang])}</p><button class="primary-button" data-action="continue">${escape(t('thirdContinue'))}<span aria-hidden="true">→</span></button></div><div class="privacy-portrait"><img class="privacy-character" src="/assets/characters/aizhan_base.png" alt="${escape(meta.name[lang])}"/><span>${escape(meta.name[lang])}</span></div><div class="privacy-stamp" aria-hidden="true">????</div></section></div>`
}

function decisionScreen(v: View) {
  const decision = v.decision!
  const translated = DECISION_EN[decision.id]
  const question = lang === 'en' && translated ? translated.question : decision.question
  const options = decision.options.map((option) => {
    const label = lang === 'en' && translated ? translated.options[option.id] ?? option.text : option.text
    return `<button class="choice-card vn-choice" data-choice="${escape(option.id)}"><span class="choice-index">${String.fromCharCode(65 + decision.options.indexOf(option))}</span><span>${escape(label)}</span><i aria-hidden="true">→</i></button>`
  }).join('')
  const askedMemo = data.steps.find((step) => step.id === 'accomplice_asks')
  const originalMemo = askedMemo && 'memo' in askedMemo ? askedMemo.memo ?? '' : ''
  const line = decision.id === 'key'
    ? (lang === 'ru' ? originalMemo : "There's less than we agreed. Send the key, I'll check it myself.")
    : question
  const character = v.progress ? 'erlan_tense.png' : v.trust < 25 ? 'damir_panic.png' : v.trust < 40 ? 'damir_nervous.png' : decision.id === 'key' ? 'damir_pushy.png' : 'damir_base.png'
  const status = v.progress ? progressBars(v) : `<div class="trust-metric"><span>${escape(t('trust'))}</span><strong>${v.trust}%</strong><i><b style="width:${v.trust}%"></b></i></div>`
  const clueAction = v.progress ? `<button class="evidence-toggle" data-action="open-investigation"><span>⌕</span>${escape(t('traceProgress'))}<i aria-hidden="true">↗</i></button>` : ''
  const actorLabel = v.progress ? t('investigator') : t('messageFromDamir')
  const smallLabel = v.progress ? t('traceProgress') : (lang === 'ru' ? 'личный чат' : 'private chat')
  return `<section class="vn-scene messenger-vn ${v.progress ? 'investigator-vn' : ''}" style="--scene-bg:url('/assets/backgrounds/${v.progress ? 'bg_bureau.jpg' : 'bg_apartment_night.jpg'}')"><div class="vn-light"></div><div class="messenger-panel"><div class="messenger-top"><span class="online-dot"></span><div><strong>${escape(actorLabel)}</strong><small>${escape(smallLabel)}</small></div>${clueAction}</div><div class="message-bubble"><span>${escape(v.progress ? t('investigator') : t('messageFromDamir'))}</span><p>${escape(line)}</p></div>${status}</div><div class="vn-character damir-character"><img src="/assets/characters/${character}" alt="${escape(v.progress ? (lang === 'ru' ? 'Игрок' : 'Player') : (lang === 'ru' ? 'Дамир' : 'Damir'))}" /></div><section class="vn-dialog decision-dialog"><div class="dialog-speaker"><span class="speaker-mark"></span><strong>${escape(lang === 'ru' ? 'ТВОЙ ХОД' : 'YOUR MOVE')}</strong><span>${escape(t('act2'))}</span></div><p class="dialog-prompt">${escape(lang === 'ru' ? 'Выбери, как поступить.' : 'Choose how to proceed.')}</p><div class="choice-list vn-choice-list">${options}</div></section><div class="scene-number">${v.progress ? '04 / 06' : '03 / 06'}</div></section>`
}

function defenseScreen(v: View) {
  const options = v.disputes.map((dispute) => `<button class="evidence-card ${selectedDispute === dispute.id ? 'selected' : ''}" data-inspect-dispute="${escape(dispute.id)}"><span class="evidence-index">${String(v.disputes.indexOf(dispute) + 1).padStart(2, '0')}</span><span><small>${escape(t('selectedEvidence'))}</small><strong>${escape(simpleEnglish(dispute.text, lang === 'en'))}</strong></span><i aria-hidden="true">↗</i></button>`).join('')
  const selected = v.disputes.find((dispute) => dispute.id === selectedDispute)
  const endpoints = selected ? `<div class="evidence-endpoints"><span>${escape(nodeLabel(selected.a, v))}</span><i></i><span>${escape(nodeLabel(selected.b, v))}</span></div>` : ''
  const preview = selected ? `<div class="dispute-preview"><span class="panel-kicker">${escape(t('selectedEvidence'))}</span><p>${escape(simpleEnglish(selected.text, lang === 'en'))}</p>${endpoints}<button class="primary-button" data-action="submit-dispute">${escape(lang === 'ru' ? 'Оспорить эту улику' : 'Challenge this evidence')}<span aria-hidden="true">→</span></button></div>` : `<div class="dispute-preview empty-preview"><span class="panel-kicker">${escape(t('courtHelp'))}</span><p>${escape(lang === 'ru' ? 'Выбери материал обвинения, чтобы увидеть, что именно предстоит оспорить.' : 'Select a piece of evidence to see what you can challenge.')}</p></div>`
  return `<section class="defense-scene" style="--scene-bg:url('/assets/backgrounds/bg_courtroom.jpg')"><div class="defense-wash"></div><div class="defense-copy"><span class="panel-kicker">${escape(t('act3'))}</span><h2>${escape(t('courtTitle'))}</h2><p>${escape(t('courtHelp'))}</p><div class="defense-evidence-list">${options}</div></div><div class="defense-portrait"><img src="/assets/characters/prosecutor_stare.png" alt="${escape(lang === 'ru' ? 'Прокурор' : 'Prosecutor')}"/><div class="court-note"><strong>${escape(t('confidence'))}</strong><span>${Math.round((v.verdict?.charges[0]?.confidence ?? 0) * 100)}%</span></div></div><section class="defense-dialog"><div class="defense-inspect">${preview}</div><button class="secondary-button no-dispute" data-dispute="">${escape(t('noDispute'))}<span aria-hidden="true">→</span></button></section></section>`
}

function verdictScreen(v: View, end: boolean) {
  const verdict = v.verdict
  const title = end ? t('ending') : t('verdict')
  const charges = verdict?.charges.map((charge) => `<li><span>${escape(simpleEnglish(charge.name, lang === 'en'))}</span><strong>${Math.round(charge.confidence * 100)}%</strong></li>`).join('') ?? ''
  const button = end ? `<button class="primary-button" data-action="restart">${escape(t('tryAgain'))}<span aria-hidden="true">↻</span></button>` : `<button class="primary-button" data-action="continue">${escape(t('continue'))}<span aria-hidden="true">→</span></button>`
  const reportButton = `<button class="secondary-button report-trigger" data-action="open-report">${escape(t('evidenceReport'))}<span aria-hidden="true">⌕</span></button>`
  const lessons = end && v.lessons.length ? `<section class="lessons-report"><span class="panel-kicker">${escape(t('yourTraces'))}</span>${v.lessons.map((lesson) => `<article><p>${lesson.decisions.map(({ id, chosen }) => escape(decisionLabel(id, chosen))).join(' · ')}</p><strong>−${lesson.yearsSaved} ${escape(lang === 'ru' ? 'лет' : 'years')}</strong></article>`).join('')}</section>` : ''
  const noKey = end && !v.revealed ? `<p class="no-key-line">⌑ ${escape(t('noKey'))}</p>` : ''
  return `<section class="verdict-scene ${end ? 'end-scene' : 'court-scene'}" style="--scene-bg:url('/assets/backgrounds/bg_courtroom.jpg')"><div class="verdict-glow"></div><div class="verdict-summary"><span class="panel-kicker">${escape(t('act3'))} · ${escape(end ? t('evidenceReport') : t('publicRecord'))}</span><h2>${escape(title)}</h2><p class="verdict-lead">${escape(lang === 'ru' ? (end ? 'Каждое решение оставило след. Посмотри, что увидело следствие и что раскрыл ключ.' : 'Суд сопоставляет публичные переводы, показания и раскрытые операции.') : (end ? 'Each choice left a trace. Review what the investigators saw and what the key revealed.' : 'The court weighs public transfers, testimony and any disclosed operations.'))}</p><div class="verdict-stats"><div><span>${escape(t('years'))}</span><strong>${verdict?.years ?? 0}</strong></div><div><span>${escape(t('stolen'))}</span><strong>${money(verdict?.money.stolen ?? 0)}</strong></div><div><span>${escape(t('kept'))}</span><strong>${money(verdict?.money.kept ?? 0)}</strong></div></div><ul class="charge-list">${charges}</ul>${noKey}${lessons}<div class="verdict-actions">${reportButton}${button}</div></div><div class="verdict-character"><img src="/assets/characters/${end ? 'erlan_broken.png' : 'prosecutor_stare.png'}" alt=""/></div></section>`
}

function decisionLabel(id: DecisionId, chosen: string) {
  const ru = DECISION_EN[id]
  if (lang === 'en' && ru) return ru.options[chosen] ?? chosen
  return DECISIONS[id].options[chosen] ?? chosen
}

function nodeLabel(id: string, v: View) {
  const node = [...v.graph.nodes, ...(v.revealed?.nodes ?? [])].find((entry) => entry.id === id)
  if (!node) return id
  if (node.kind === 'address') return `${t('address')} ${short(node.address)}`
  if (node.kind === 'sealed') return node.opened ? t('open') : t('sealed')
  if (node.kind === 'wallet') return t('open')
  return nodeLabels().person(node.person)
}

function bind(v: View) {
  if (soundEnabled) {
    sound.setVolume('master', 0.8)
    sound.setVolume('ambience', 0.48)
    sound.setVolume('effects', 0.78)
    app.querySelectorAll<HTMLButtonElement>('button').forEach((button) => button.addEventListener('click', () => { sound.unlock(); sound.play('click') }))
  }
  app.querySelector<HTMLButtonElement>('[data-action="language"]')?.addEventListener('click', () => {
    lang = lang === 'ru' ? 'en' : 'ru'
    localStorage.setItem(LANG_KEY, lang)
    render()
  })
  app.querySelector<HTMLButtonElement>('[data-action="open-location"]')?.addEventListener('click', () => {
    locationOpen = true; roomSelection = null; render(); app.querySelector<HTMLElement>('#location-room')?.focus()
  })
  app.querySelector<HTMLButtonElement>('[data-action="close-location"]')?.addEventListener('click', () => {
    locationOpen = false; roomSelection = null; render(); app.querySelector<HTMLButtonElement>('[data-action="open-location"]')?.focus()
  })
  app.querySelectorAll<HTMLButtonElement>('[data-room-point]').forEach((button) => button.addEventListener('click', () => {
    const point = button.dataset.roomPoint as 'board' | 'desk' | 'file'
    const stands = { board: { x: 47, y: 70 }, desk: { x: 65, y: 69 }, file: { x: 36, y: 75 } }
    roomSelection = point
    app.querySelectorAll('.room-hotspot').forEach((hotspot) => hotspot.classList.toggle('is-active', hotspot === button))
    moveRoomWalker(stands[point].x, stands[point].y)
    const inspector = app.querySelector<HTMLElement>('.room-inspector')
    if (inspector) inspector.innerHTML = roomInspector(v, point)
  }))
  app.querySelector<HTMLElement>('.room-inspector')?.addEventListener('click', (event) => {
    if (!(event.target as HTMLElement).closest('[data-room-action="activate"]')) return
    if (roomSelection === 'board') { locationOpen = false; roomSelection = null; render(); return }
    if (roomSelection === 'desk') {
      if (!v.hunt?.payees.length) return
      locationOpen = false; roomSelection = null; composeOpen = true; render(); return
    }
    if (roomSelection === 'file') { locationOpen = false; roomSelection = null; fileOpen = true; photoZoom = false; render() }
  })
  app.querySelector<HTMLElement>('#location-room')?.addEventListener('click', (event) => {
    const target = event.target as HTMLElement
    if (target.closest('.room-hotspot, .room-inspector, .room-heading, .room-footnote')) return
    const room = event.currentTarget as HTMLElement
    const rect = room.getBoundingClientRect()
    const x = ((event as MouseEvent).clientX - rect.left) / rect.width * 100
    const y = ((event as MouseEvent).clientY - rect.top) / rect.height * 100
    if (x < 27 || x > 68 || y < 65 || y > 91) return
    roomSelection = null
    app.querySelectorAll('.room-hotspot').forEach((hotspot) => hotspot.classList.remove('is-active'))
    moveRoomWalker(x, y)
    const inspector = app.querySelector<HTMLElement>('.room-inspector')
    if (inspector) inspector.innerHTML = roomInspector(v, null)
  })
  app.querySelector<HTMLButtonElement>('[data-action="continue"]')?.addEventListener('click', () => run({ type: 'continue' }))
  app.querySelector<HTMLButtonElement>('[data-action="restart"]')?.addEventListener('click', () => {
    state = newGame(); localStorage.removeItem(SAVE_KEY); toast = null; selectedNode = null; selectedPayment = null; reportTab = 'traces'; render()
  })
  app.querySelector<HTMLButtonElement>('[data-action="sound"]')?.addEventListener('click', () => {
    soundEnabled = !soundEnabled
    localStorage.setItem('zcash-game-sound', soundEnabled ? 'on' : 'off')
    if (soundEnabled) sound.unlock()
    sound.setVolume('master', soundEnabled ? 0.8 : 0)
    sound.setVolume('ambience', soundEnabled ? 0.48 : 0)
    sound.setVolume('effects', soundEnabled ? 0.78 : 0)
    render()
  })
  app.querySelector<HTMLButtonElement>('[data-action="motion"]')?.addEventListener('click', () => {
    motionEnabled = !motionEnabled
    localStorage.setItem('zcash-game-motion', motionEnabled ? 'on' : 'off')
    render()
  })
  app.querySelectorAll<SVGGElement>('[data-node]').forEach((node) => {
    const selectNode = () => {
      const id = node.dataset.node!
      if (linkMode) {
        if (linkPicks.includes(id)) return
        linkPicks = [...linkPicks, id].slice(-2)
      } else {
        selectedNode = id; selectedPayment = null
        if (soundEnabled) { sound.unlock(); sound.play('open') }
      }
      render()
    }
    node.addEventListener('click', selectNode)
    node.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selectNode() } })
  })
  app.querySelectorAll<SVGGElement>('[data-payment]').forEach((node) => {
    const inspectPayment = () => { selectedPayment = node.dataset.payment ?? null; selectedNode = null; if (soundEnabled) { sound.unlock(); sound.play('open') }; render() }
    node.addEventListener('click', inspectPayment)
    node.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); inspectPayment() } })
  })
  app.querySelector<HTMLButtonElement>('[data-action="casefile"]')?.addEventListener('click', () => { fileOpen = true; photoZoom = false; if (soundEnabled) { sound.unlock(); sound.play('open') }; render() })
  app.querySelectorAll<HTMLButtonElement>('[data-action="close-file"]').forEach((button) => button.addEventListener('click', () => { fileOpen = false; photoZoom = false; render() }))
  app.querySelectorAll<HTMLButtonElement>('[data-action="zoom-photo"]').forEach((button) => button.addEventListener('click', () => { photoZoom = !photoZoom; render() }))
  app.querySelectorAll<HTMLButtonElement>('[data-action="close-compose"]').forEach((button) => button.addEventListener('click', () => { composeOpen = false; render() }))
  app.querySelector<HTMLButtonElement>('[data-action="compose"]')?.addEventListener('click', () => { composeOpen = true; if (soundEnabled) { sound.unlock(); sound.play('open') }; render() })
  app.querySelector<HTMLButtonElement>('[data-action="open-investigation"]')?.addEventListener('click', () => { investigationBoardOpen = true; if (soundEnabled) { sound.unlock(); sound.play('open') }; render() })
  app.querySelectorAll<HTMLButtonElement>('[data-action="close-investigation"]').forEach((button) => button.addEventListener('click', () => { investigationBoardOpen = false; render() }))
  app.querySelector<HTMLButtonElement>('[data-action="open-report"]')?.addEventListener('click', () => { reportGraphOpen = true; reportTab = 'traces'; if (soundEnabled) { sound.unlock(); sound.play('reveal') }; render() })
  app.querySelectorAll<HTMLButtonElement>('[data-action="close-report"]').forEach((button) => button.addEventListener('click', () => { reportGraphOpen = false; render() }))
  app.querySelectorAll<HTMLButtonElement>('[data-report-tab]').forEach((button) => button.addEventListener('click', () => { reportTab = button.dataset.reportTab === 'key' ? 'key' : 'traces'; render() }))
  app.querySelector<HTMLButtonElement>('[data-action="open-address"]')?.addEventListener('click', () => {
    const node = v.graph.nodes.find((entry) => entry.id === selectedNode)
    if (node?.kind === 'address') run({ type: 'open', address: node.address })
  })
  app.querySelector<HTMLButtonElement>('[data-action="link-mode"]')?.addEventListener('click', () => { linkMode = true; linkPicks = []; render() })
  app.querySelector<HTMLButtonElement>('[data-action="cancel-link"]')?.addEventListener('click', () => { linkMode = false; linkPicks = []; render() })
  app.querySelector<HTMLButtonElement>('[data-action="confirm-link"]')?.addEventListener('click', () => {
    if (linkPicks.length !== 2) return
    const addresses = linkPicks.map((id) => v.graph.nodes.find((node) => node.id === id)).filter((node): node is Extract<GraphNode, { kind: 'address' }> => node?.kind === 'address')
    if (addresses.length !== 2) return
    const [a, b] = addresses
    linkMode = false; linkPicks = []
    if (soundEnabled) { sound.unlock(); sound.play('open') }
    run({ type: 'link', a: a.address, b: b.address })
  })
  app.querySelector<HTMLFormElement>('#pitch-form')?.addEventListener('submit', (event) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget as HTMLFormElement)
    const as = String(form.get('as') ?? '')
    const amount = Number(form.get('amount'))
    const day = String(form.get('day') ?? '')
    if (as && amount && day) { composeOpen = false; run({ type: 'attack', as, amount, day }) }
  })
  app.querySelectorAll<HTMLButtonElement>('[data-inspect-dispute]').forEach((button) => button.addEventListener('click', () => { selectedDispute = button.dataset.inspectDispute ?? null; if (soundEnabled) { sound.unlock(); sound.play('open') }; render() }))
  app.querySelector<HTMLButtonElement>('[data-action="submit-dispute"]')?.addEventListener('click', () => { if (selectedDispute) run({ type: 'dispute', id: selectedDispute }) })
  app.querySelectorAll<HTMLButtonElement>('[data-choice]').forEach((button) => button.addEventListener('click', () => run({ type: 'choose', option: button.dataset.choice! })))
  app.querySelectorAll<HTMLButtonElement>('[data-dispute]').forEach((button) => button.addEventListener('click', () => run({ type: 'dispute', id: button.dataset.dispute || null })))
  app.querySelector<HTMLElement>('.modal-backdrop')?.addEventListener('click', (event) => { if (event.target !== event.currentTarget) return; fileOpen = composeOpen = investigationBoardOpen = reportGraphOpen = false; render() })
}

function run(action: Action) {
  try {
    const result = act(state, action, data)
    state = result.state
    localStorage.setItem(SAVE_KEY, JSON.stringify(state))
    if (soundEnabled) { sound.unlock(); sound.react(result.events) }
    const feedback: string[] = []
    for (const event of result.events) {
      if (event.type === 'link') feedback.push(event.proven ? t('linkSuccess') : t('linkFail'))
      if (event.type === 'attack') {
        feedback.push(event.result === 'ok' ? t('attackOk') : t(({ own: 'wrongOwn', stranger: 'wrongStranger', amount: 'wrongAmount', day: 'wrongDay' })[event.result] as keyof typeof COPY.ru))
        if (event.result === 'ok') reaction = { image: event.target === 'target1' ? 'marat_devastated.png' : 'timur_angry.png', label: lang === 'ru' ? 'Последствия письма' : 'The message had consequences' }
      }
      if (event.type === 'out-of-tries') feedback.push(t('tries'))
      if (event.type === 'chose') {
        feedback.push(`${lang === 'ru' ? 'Выбрано' : 'Chosen'}: ${decisionLabel(event.decision, event.option)}`)
        reaction = event.decision === 'key'
          ? { image: event.option === 'refuse' ? 'damir_panic.png' : event.option === 'full' ? 'damir_base.png' : 'damir_nervous.png', label: `${t('trust')}: ${view(state, data).trust}%` }
          : { image: 'erlan_focused.png', label: decisionLabel(event.decision, event.option) }
      }
      if (event.type === 'trust') feedback.push(`${t('trust')}: ${event.from} → ${event.to}%`)
      if (event.type === 'time') feedback.push(`${t('timeLeft')}: ${event.to}`)
      if (event.type === 'progress') feedback.push(`${t('progressNow')}: ${Math.round(event.to.linked * 100)} · ${Math.round(event.to.traced * 100)} · ${Math.round(event.to.named * 100)}%`)
      if (event.type === 'dispute') reaction = { image: event.result === 'caught' ? 'prosecutor_smile.png' : 'prosecutor_stare.png', label: lang === 'ru' ? ({ caught: 'Ключ опроверг заявление', ok: 'Связь ослаблена', weak: 'Возражение почти не повлияло' } as const)[event.result] : ({ caught: 'The key disproved the claim', ok: 'The connection weakened', weak: 'The objection had little effect' } as const)[event.result] }
    }
    if (action.type === 'open') feedback.push(t('opened'))
    toast = feedback.length ? feedback.join(' · ') : null
    selectedNode = null
    selectedPayment = null
    selectedDispute = null
    if (reactionTimer) window.clearTimeout(reactionTimer)
    render()
    if (toast) window.setTimeout(() => { toast = null; app.querySelector('.toast')?.remove() }, 3200)
    if (reaction) reactionTimer = window.setTimeout(() => { reaction = null; app.querySelector('.character-reaction')?.remove() }, 3000)
  } catch (error) {
    toast = `${t('error')}: ${error instanceof Error ? error.message : String(error)}`
    render()
  }
}

function bootError(error: unknown) {
  app.innerHTML = `<section class="boot-error"><h1>${escape(lang === 'ru' ? 'Не удалось загрузить игру' : 'Could not load the game')}</h1><p>${escape(error instanceof Error ? error.message : String(error))}</p><button class="primary-button" onclick="location.reload()">${escape(lang === 'ru' ? 'Обновить страницу' : 'Reload')}</button></section>`
}

try { render() } catch (error) { bootError(error) }
