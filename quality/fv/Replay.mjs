import assert from 'node:assert/strict'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { isMainThread, parentPort, workerData } from 'node:worker_threads'
import { pronouncement, publicEpisodes } from '../../src/web/casefall/model.ts'
import { checkChoiceRoutes, checkDelegate, checkPriorLetters, patternPath } from './HuntReplay.mjs'
import { checkPromise } from './PactReplay.mjs'

const day = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC' })
const gameFields = ['phase', 'misses', 'hide', 'key', 'account', 'cash', 'access', 'replies', 'preview', 'advance']
const encode = (fields, record) => fields.map((field) => record[field] ?? '-').join('|')
export const edge = (from, to, label) => label ? from + ' → ' + label + ' → ' + to : from + ' → ' + to

const numericSet = values => '{' + values.toSorted((a, b) => a - b).join(',') + '}'

export function readGraph(dot, { fields = gameFields, labels = false } = {}) {
  const nodes = new Map()
  for (const [, id, label] of dot.matchAll(/^(-?\d+) \[label="(\/.+)"/gm)) {
    const pairs = [...label.replaceAll('\\"', '"').matchAll(/(\w+) = (?:"([^"]+)"|(\d+)|\{([\d, ]*)\})/g)]
    const record = Object.fromEntries(pairs.map(([, name, str, num, set]) =>
      [name, str ?? num ?? numericSet(set ? set.split(',').map(Number) : [])]))
    assert.deepEqual(Object.keys(record).sort(), [...fields].sort())
    nodes.set(id, encode(fields, record))
  }

  const edges = new Set()
  // Дуги ожидания из TLC без метки действия не входят в Next.
  for (const [, from, to, label] of dot.matchAll(/^(-?\d+) -> (-?\d+) \[label="([^"]+)"/gm)) {
    assert(nodes.has(from) && nodes.has(to), 'TLC DOT: неизвестное состояние')
    edges.add(edge(nodes.get(from), nodes.get(to), labels ? label : undefined))
  }
  return { states: new Set(nodes.values()), edges }
}

const openNotes = (graph) => graph.nodes
  .filter((node) => node.kind === 'sealed' && node.opened)
  .map((node) => node.txid)
  .sort()

export async function loadRecordedData(root) {
  // Под обычным файлом загрузчик не найдёт файлы с ключами.
  process.env.WALLETS_DIR = join(root, 'data', 'scenario.json')
  const { loadData, source } = await import(pathToFileURL(join(root, 'src/cli/data.ts')))
  assert.equal(source, 'recorded')
  return loadData()
}

export function gameSnapshot(state, current) {
  return encode(gameFields, {
    ...state.choices,
    account: current.account,
    phase: current.phase,
    advance: Number(current.canContinue),
    misses: current.hunt?.tried.length ?? 0,
    access: current.revealed ? state.choices.key : '-',
    replies: ['court', 'end'].includes(state.phase) ? 1 : 0,
    preview: current.preview?.operations.length ?? 0,
  })
}

export async function replay({ root, edges, firstMisses, profiles = [], disclosureOnly = false }) {
  const { act, view, newGame, stepsOf, projectScene, InvalidAction } = await import(pathToFileURL(join(root, 'src/game/engine.ts')))
  const { DECISIONS, ENDINGS } = await import(pathToFileURL(join(root, 'src/game/content.ts')))
  const data = await loadRecordedData(root)
  const episodes = publicEpisodes(data)
  const { Session } = await import(pathToFileURL(join(root, 'src/game/session.ts')))
  const seen = new Set()
  const actual = new Set()
  const representatives = new Map()
  const tryStep = (state, action) => act(state, action, data)

  const scene = state => projectScene(view(state, data))
  const strategy = { scene, play: tryStep, InvalidAction }

  function observe(state, actions) {
    const current = view(state, data)
    const { key, account } = state.choices
    const trial = ['defense', 'court', 'end'].includes(state.phase)
    const hasKey = key === 'full' || key === 'incoming'
    const model = gameSnapshot(state, current)
    assert.equal(current.phase, state.phase, 'Фаза кадра: ' + model)
    const watch = ['prologue', 'hunt:target3', 'court'].includes(state.phase)
    const board = ['hunt:target1', 'hunt:target2'].includes(state.phase)
    const player = board || ['prologue', 'receive', 'hunt:target3'].includes(state.phase)
    assert.equal(current.observer, trial ? 'court' : player ? 'player' : 'investigator', model)
    assert.equal(current.canContinue, watch, 'ContinueGate: ' + model)
    assert.equal(Boolean(current.hunt), board, model)
    assert.equal(current.time === null, player, model)
    assert.equal(current.progress === null, player, model)
    if (current.phase !== 'end') assert.equal(current.yearsWithoutDispute, null, model)
    const decision = !trial && !watch && !board
    assert.equal(current.decision?.id ?? null, decision ? state.phase : null, model)
    if (decision) assert(current.decision.options.length > 0, model)
    assert.equal(current.disputes.length > 0, state.phase === 'defense', model)
    seen.add(model)
    if (!representatives.has(model)) {
      representatives.set(model, actions)
      if (!board) {
        for (const type of ['delegate', 'pattern', 'pact']) assert.throws(() => tryStep(state, { type }), InvalidAction)
      }
    }

    if (state.phase === 'prologue') {
      assert.deepEqual(current.preview, {
        location: 'court',
        operations: [{ id: 'sealed-1', opened: false }, { id: 'sealed-2', opened: false }],
      }, 'PreviewGate: prologue')
      assert.equal(current.observer, 'player')
      assert.equal(current.verdict, null)
      assert.deepEqual(current.graph, { nodes: [], payments: [], links: [] })
    } else assert.equal(current.preview, null, 'PreviewGate: ' + state.phase)
    assert.equal(current.account, account ?? null, 'AccountGate: ' + model)
    if (state.phase === 'defense') assert.equal(current.verdict.disputeResult, null, 'OneReply: ' + model)
    assert(current.trust >= 0 && current.trust <= 100)
    assert(current.time === null || [1, 2, 3].includes(current.time))
    if (current.progress) assert(Object.values(current.progress).every((value) => value >= 0 && value <= 1))
    assert.equal(openNotes(current.graph).length, 0)
    assert(!current.graph.payments.some((payment) => payment.source === 'key' || payment.memo))
    assert.equal(Boolean(current.revealed), trial && hasKey, 'DisclosureGate: ' + model)

    if (trial) {
      for (const id of ['accomplice_share', 'accomplice_asks']) {
        assert(current.graph.nodes.some(n => n.kind === 'sealed' && !n.opened && n.txid === data.txids[id]),
          'PreviewGate: отсутствует публичное основание пролога в ' + model)
      }
    }
    if (current.revealed) {
      const visible = stepsOf(state, data)
      const txids = new Set(visible.map((item) => data.txids[item.id]))
      const permitted = data.disclose(key).txs
        .filter((tx) => txids.has(tx.txid) && tx.notes.length)
        .map((tx) => tx.txid)
        .sort()
      assert.deepEqual(openNotes(current.revealed), permitted)
      for (const item of visible) {
        if (item.id.startsWith('t3_') || (account === 'move' && /^(now_|later_)/.test(item.id))) {
          assert(!permitted.includes(data.txids[item.id]))
        }
      }
      const payments = current.revealed.payments.filter((payment) => payment.source === 'key')
      assert(payments.every((payment) => permitted.includes(payment.txid)))
      if (key === 'incoming') {
        const received = visible.filter(step => step.kind === 'send' && step.to === 'player_main')
        assert.deepEqual(permitted, received.map(step => data.txids[step.id]).sort(), 'Ожидаются только входящие шаги сценария')
        assert.equal(payments.length, received.length)
        assert(payments.every((payment) => payment.to === 'wallet:player' && payment.from === 'tx:' + payment.txid))
      }
    }
    return { state, view: current, model, actions }
  }

  function step(from, action) {
    const before = JSON.stringify(from.state)
    const result = tryStep(from.state, action)
    assert.equal(JSON.stringify(from.state), before)
    const to = observe(result.state, [...from.actions, action])
    const transition = edge(from.model, to.model, action.type === 'delegate' ? 'Delegate' : 'Play')
    const changed = from.view.phase !== to.view.phase
    assert.deepEqual(result.events.filter(e => e.type === 'phase'),
      changed ? [{ type: 'phase', phase: to.view.phase }] : [], transition)
    const start = from.view.time, end = to.view.time
    assert.deepEqual(result.events.filter(e => e.type === 'time'),
      start !== null && end !== null && start !== end ? [{ type: 'time', from: start, to: end }] : [], transition)
    assert(edges.has(transition), 'TLC: ' + transition)
    actual.add(transition)
    return { ...to, events: result.events }
  }

  function letters(hunt) {
    return hunt.payees.flatMap(({ address }) => hunt.amounts
      .flatMap((amount) => hunt.days.map((day) => ({ type: 'attack', as: address, amount, day }))))
  }

  function hunt(from, misses) {
    let current = from
    for (let i = 0; i <= Math.min(2, misses); i++) {
      const board = current.view.hunt
      const good = i === misses
      assert(board && board.triesLeft === 3 - i)
      checkDelegate(current.state, step(current, { type: 'delegate' }), scene)
      step(current, { type: 'link', a: current.view.target.address, b: board.payees[0].address })
      const letter = letters(board).find((option) => {
        if (board.tried.some((past) => option.day === past.day && option.amount === past.amount && option.as === past.as)) {
          return false
        }
        return tryStep(current.state, option).events.some((event) => event.type === 'attack' && (event.result === 'ok') === good)
      })
      assert(letter)
      current = step(current, letter)
      if (!good && i < 2) assert.throws(() => tryStep(current.state, letter))
      assert.equal(current.events.some((event) => event.type === 'out-of-tries'), !good && i === 2)
    }
    return current
  }

  const boardGraph = { states: new Set(), edges: new Set() }

  function boardFrame(state) {
    const { graph, hunt, target } = projectScene(view(state, data))
    const { addresses, transactions } = hunt.labels
    const visible = new Set(hunt.txs.flatMap(tx => [...tx.from, ...tx.to.map(o => o.address)]))
    assert.equal(Object.keys(addresses).length, visible.size)
    assert.equal(Object.keys(transactions).length, hunt.txs.length)
    assert.equal(graph.nodes.length, visible.size)
    assert(graph.nodes.every(n => n.kind === 'address' && visible.has(n.address)))
    const number = address => Number(addresses[address].slice(1))
    assert.equal(number(target.address), 1)
    assert.deepEqual([...visible].map(number).sort((a, b) => a - b), [...visible].map((_, i) => i + 1))
    assert.deepEqual(hunt.txs.map(tx => transactions[tx.txid]).sort(), hunt.txs.map((_, i) => 'T' + (i + 1)).sort())
    // В Board.tla адреса 1..5, пара 14 обозначает A1 и A4.
    const pair = (a, b) => Number([number(a), number(b)].sort().join(''))
    const linked = numericSet(hunt.linked.map(([a, b]) => pair(a, b)))
    assert.equal(numericSet(graph.links.map(l => pair(l.a.slice(5), l.b.slice(5)))), linked)
    const id = [target.id === 'target1' ? 1 : 2, numericSet(hunt.opened.map(number)), linked].join('|')
    return { id, hunt, visible: [...visible] }
  }

  function auditBoards(begin) {
    const pending = [begin]
    const keys = new Set()
    let pitches = 0
    let fewestMisses = Infinity
    let exits = 0
    let longest = 0
    while (pending.length) {
      const state = pending.pop()
      const { id, hunt: board, visible } = boardFrame(state)
      if (keys.has(id)) continue
      keys.add(id)

      boardGraph.states.add(id)
      function follow(result, action) {
        const next = boardFrame(result.state)
        for (const kind of ['addresses', 'transactions']) {
          for (const [key, label] of Object.entries(board.labels[kind])) {
            assert.equal(next.hunt.labels[kind][key], label, 'Перенумерация доски ' + id)
          }
        }
        assert.equal(next.hunt.triesLeft, board.triesLeft)
        boardGraph.edges.add(edge(id, next.id, action))
        if (!keys.has(next.id)) pending.push(result.state)
      }
      for (const a of visible) {
        const open = { type: 'open', address: a }
        if (board.opened.includes(a)) assert.throws(() => tryStep(state, open), /уже открыт/)
        else follow(tryStep(state, open), 'Open')
        for (const b of visible) {
          const link = { type: 'link', a, b }
          if (a === b || board.linked.some(pair => pair.includes(a) && pair.includes(b))) {
            assert.throws(() => tryStep(state, link), /два разных|уже связаны/)
            continue
          }
          const result = tryStep(state, link)
          const proven = board.txs.some(tx => tx.from.includes(a) && tx.from.includes(b))
          assert.deepEqual(result.events, [{ type: 'link', proven }], 'BoardEvidence: ' + id)
          if (!proven) assert.deepEqual(result.state, state)
          follow(result, proven ? 'Link' : 'Unproven')
        }
      }

      const misses = []
      let hits = 0
      const options = letters(board)
      for (const option of options) {
        const result = tryStep(state, option)
        if (result.events.some((event) => event.type === 'attack' && event.result === 'ok')) hits++
        else misses.push(option)
      }
      assert(hits >= 1)
      // Позиции Board не включают ошибки. Проверяем оба выхода после 0, 1 и 2 разных промахов.
      let prefix = state
      for (let i = 0; i <= 2; i++) {
        if (i) prefix = tryStep(prefix, misses[i - 1]).state
        assert.equal(scene(prefix).hunt.triesLeft, 3 - i)
        if (i && state === begin) {
          checkPriorLetters(prefix, strategy)
          checkPriorLetters(prefix, strategy, true)
        }
        checkPromise(prefix, strategy)
        checkDelegate(prefix, tryStep(prefix, { type: 'delegate' }), scene)
        longest = Math.max(longest, patternPath(prefix, strategy).length - 1)
        exits++
      }
      pitches += options.length
      fewestMisses = Math.min(fewestMisses, options.length - hits)
    }
    return { boards: keys.size, pitches, fewestMisses, exits, longest }
  }

  function walk(current, routes, endings) {
    if (current.view.decision) {
      for (const { id } of current.view.decision.options) {
        walk(step(current, { type: 'choose', option: id }), routes, endings)
      }
      return
    }
    if (current.state.phase === 'hunt:target3') {
      assert.equal(current.view.hunt, null)
      const { nodes, payments, links } = current.view.graph
      assert.deepEqual([nodes.length, payments.length, links.length], [2, 0, 0])
      walk(step(current, { type: 'continue' }), routes, endings)
      return
    }

    assert.equal(current.state.phase, 'defense')
    const choices = current.state.choices
    assert.equal(Object.hasOwn(choices, 'account'), choices.hide !== 'public' && choices.key === 'full')
    assert.equal(Object.hasOwn(choices, 'cash'), choices.hide !== 'public')
    const steps = stepsOf(current.state, data)
    const ids = steps.map((item) => item.id)
    // Берём только эту ветку, независимо от списка всех возможных платежей в клиенте.
    const losses = steps.filter(step => step.when.some(fact => fact.startsWith('robbed:')))
    assert.equal(losses.length, 2)
    const days = losses.map(step => day.format(new Date(step.storyTime)))
    assert(['accomplice_share', 'accomplice_asks'].every((id) => ids.includes(id)))
    assert.equal(ids.filter((id) => id.startsWith('later_')).length, choices.cash === 'later' ? current.view.time : 0)

    const replies = []
    let silent
    for (const pick of [null, ...current.view.disputes]) {
      const court = step(current, { type: 'dispute', id: pick?.id ?? null })
      assert.throws(() => tryStep(court.state, { type: 'dispute', id: null }))
      const end = step(court, { type: 'continue' })
      assert.equal(end.state.phase, 'end')
      assert.throws(() => tryStep(end.state, { type: 'continue' }))
      // Done в TLC означает завершение, которому в движке соответствует отказ на действие.
      actual.add(edge(end.model, end.model, 'Play'))

      const verdict = court.view.verdict
      assert.deepEqual(verdict, end.view.verdict)
      const announced = projectScene(court.view)
      assert.equal(announced.endingText, null, 'Разбор до окончания суда')
      const summary = projectScene(end.view)
      assert.equal(summary.endingText, ENDINGS[verdict.ending])
      assert.deepEqual(summary.lessons, end.view.lessons.map(lesson => ({
        ...lesson,
        decisions: lesson.decisions.map(({ id, chosen }) => ({
          id, chosen, label: DECISIONS[id].options[choices[id]],
        })),
      })), 'Разбор должен называть именно принятые решения')
      assert(verdict.years >= 2 && verdict.years <= 10)
      if (pick === null) silent = end.view
      // Сверяем штрихи с реальным приговором при молчании, без чтения challenged.weakened.
      const charges = verdict.charges.map(({ id, status }) => ({
        id, status, struck: status !== 'proven' && silent.verdict.charges.some(c => c.id === id && c.status === 'proven'),
      }))
      for (const language of ['ru', 'en']) {
        const amounts = losses.map(step => (language === 'ru' ? step.taz.replace('.', ',') : step.taz) + ' TAZ')
        assert.deepEqual(pronouncement(announced, episodes, language), {
          kind: 'verdict', years: verdict.years, kept: verdict.money.kept,
          key: choices.key, previous: choices.account === 'move', charges, days, amounts,
        }, 'Casefall: расхождение с делом ' + language + ' · ' + court.model)
      }
      assert.equal(end.view.yearsWithoutDispute, silent.verdict.years, 'База сравнения при молчании')
      assert.deepEqual(end.view.lessons, silent.lessons, 'Возражение не меняет набор альтернатив')
      for (const lesson of end.view.lessons) {
        assert(lesson.yearsSaved > 0 && silent.verdict.years - lesson.yearsSaved >= 2)
      }
      const money = verdict.money
      assert.equal(money.found, verdict.charges.find((charge) => charge.id === 'laundering').status === 'proven')
      assert.equal(money.kept, money.found ? 0 : Math.round(money.out * (choices.dest === 'drop' ? 0.7 : 1)))
      assert(0 <= money.kept && money.kept <= money.out && money.out < money.stolen)

      const response = court.events.find((event) => event.type === 'dispute')?.result ?? 'silent'
      assert.equal(verdict.disputeResult, response === 'silent' ? null : response, 'OneReply: ' + court.model)
      assert.equal(verdict.caught, response === 'caught')
      if (choices.key === 'refuse') assert(!verdict.caught)
      if (verdict.caught) assert.equal(verdict.years, current.view.verdict.years + 1)
      else assert(verdict.years <= current.view.verdict.years)

      endings.add(verdict.ending)
      replies.push([pick?.text ?? 'Молчание', response])
    }
    const route = JSON.stringify(choices)
    assert(!routes.has(route), 'Повтор маршрута: ' + route)
    routes.set(route, replies)
  }

  const first = step(observe(newGame(), []), { type: 'continue' })
  if (disclosureOnly) {
    let current = hunt(hunt(first, 0), 0)
    for (const action of [
      { type: 'choose', option: 'same' },
      { type: 'continue' },
      { type: 'choose', option: 'drop' },
      { type: 'choose', option: 'together' },
      { type: 'choose', option: 'full' },
    ]) {
      current = step(current, action)
    }
    assert.equal(current.state.phase, 'account')
    return
  }

  const second = hunt(first, firstMisses)
  const boards = firstMisses === 0 ? [auditBoards(first.state), auditBoards(second.state)] : null
  const rows = []
  const endings = new Set()
  for (let secondMisses = 0; secondMisses <= 3; secondMisses++) {
    const routes = new Map()
    walk(hunt(second, secondMisses), routes, endings)
    rows.push(routes)
  }
  const pactGraph = { states: new Set(), edges: new Set() }
  function recordPact(from, to, label) {
    pactGraph.states.add(from)
    pactGraph.states.add(to)
    pactGraph.edges.add(edge(from, to, label))
  }
  const runtime = { ...strategy, data, Session, first: first.state, projectScene, recordPact }
  const choices = profiles.map(profile => checkChoiceRoutes(profile, rows[0], runtime))
  return { seen, actual, boards, boardGraph, rows, endings, representatives, choices, pactGraph }
}

if (!isMainThread) parentPort.postMessage(await replay(workerData))
