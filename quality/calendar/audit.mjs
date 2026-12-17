import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'
import { complete } from '../../src/game/court.ts'
import { act, newGame, stepsOf } from '../../src/game/engine.ts'
import { sceneActions } from '../../src/game/scenes.ts'

const dayMs = 86_400_000
const utcStamp = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,3}))?(?:Z|\+00:00)$/
const utcDay = (time) => new Date(time).toISOString().slice(0, 10)

function parseUtc(stamp, name) {
  const parts = typeof stamp === 'string' && utcStamp.exec(stamp)
  assert(parts, name + ' · требуется дата и время с явно указанным UTC')
  const time = Date.parse(stamp)
  const iso = parts[1] + '.' + (parts[2] ?? '').padEnd(3, '0') + 'Z'
  assert(Number.isFinite(time) && new Date(time).toISOString() === iso, name + ' · недопустимая дата UTC ' + stamp)
  return time
}

const dateOf = (step) => ({ id: step.id, storyTime: step.storyTime })

function auditHunts({ data, huntDays, transaction, dates }) {
  const rhythms = []
  const findings = []
  for (const target of ['target1', 'target2']) {
    const options = huntDays[target]
    assert(Array.isArray(options) && options.length > 0, target + ' · нет вариантов HUNT_DAYS')
    for (const day of options) {
      assert(typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day), target + ' · неверный формат дня HUNT_DAYS')
      parseUtc(day + 'T00:00:00Z', 'HUNT_DAYS ' + target)
    }
    assert.equal(new Set(options).size, options.length, target + ' · повтор дня HUNT_DAYS')

    const loot = data.steps.filter((step) => !step.hidden && step.when.includes('robbed:' + target))
    assert(loot.length > 0, target + ' · нет шага ограбления')
    const acceptedDay = utcDay(dates.get(loot[0].id))
    const amount = Math.round(Number(loot[0].taz) * 1e8)
    assert(Number.isSafeInteger(amount) && amount > 0, loot[0].id + ' · неверная сумма ограбления')
    for (const step of loot) {
      const day = utcDay(dates.get(step.id))
      assert.equal(day, acceptedDay, step.id + ' · ветки ограбления должны совпадать по дню')
      assert.equal(Math.round(Number(step.taz) * 1e8), amount, step.id + ' · ветки ограбления должны совпадать по сумме')
      assert(options.includes(day), step.id + ' · день ограбления отсутствует в HUNT_DAYS: ' + day)
    }

    const supplier = data.cast[target + '_supplier']?.taddrs[0]
    assert(supplier, target + ' · нет открытого адреса поставщика')
    const payments = data.steps
      .filter((step) => !step.hidden && step.when.includes('met:' + target))
      .filter((step) => transaction(step).vout.some((out) => out.address === supplier && out.value === amount))
      .sort((a, b) => dates.get(a.id) - dates.get(b.id))
    assert(payments.length >= 2, target + ' · меньше двух платежей поставщику на сумму ограбления')

    const days = payments.map((step) => Date.parse(utcDay(dates.get(step.id)) + 'T00:00:00Z'))
    const gaps = days.slice(1).map((day, i) => (day - days[i]) / dayMs)
    const periodDays = gaps.length >= 2 && gaps[0] > 0 && gaps.every((gap) => gap === gaps[0]) ? gaps[0] : null
    const expectedDay = periodDays === null ? null : utcDay(days.at(-1) + periodDays * dayMs)
    rhythms.push({ target, gaps, acceptedDay, expectedDay })
    if (expectedDay !== null && expectedDay !== acceptedDay) {
      assert(options.includes(expectedDay), target + ' · день из ритма отсутствует в HUNT_DAYS: ' + expectedDay)
      findings.push({
        rule: 'hunt-rhythm', target, payments: payments.map(dateOf), loot: loot.map(dateOf), periodDays, expectedDay,
      })
    }
  }
  return { rhythms, findings }
}

function auditRoutes({ data, transaction, dates }) {
  const routes = complete({})
  assert.equal(routes.length, 76, 'Число маршрутов для аудита Р8')
  const shown = new Set()
  const edges = new Map()

  function visit(state) {
    const steps = stepsOf(state, data)
    const byTxid = new Map()
    for (const step of steps) {
      const txid = transaction(step).txid
      const peers = byTxid.get(txid) ?? []
      peers.push(step)
      byTxid.set(txid, peers)
      shown.add(step.id)
    }
    for (const step of steps) {
      for (const { prevTxid, prevIndex } of transaction(step).vin) {
        for (const source of byTxid.get(prevTxid) ?? []) {
          const edge = JSON.stringify([source.id, prevIndex, step.id])
          if (!edges.has(edge)) edges.set(edge, { source, prevIndex, spend: step })
        }
      }
    }
  }

  for (const choices of routes) {
    const actions = sceneActions(new URLSearchParams({ scene: 'end', ...choices }), data)
    assert(actions, 'Календарь: не удалось пройти маршрут')
    let state = newGame()
    visit(state)
    for (const action of actions) {
      state = act(state, action, data).state
      visit(state)
    }
    assert.equal(state.phase, 'end')
    assert.deepEqual(state.choices, choices)
  }

  const findings = []
  for (const { source, prevIndex, spend } of edges.values()) {
    if (dates.get(spend.id) < dates.get(source.id)) {
      findings.push({ rule: 'vin-order', source: dateOf(source), prevIndex, spend: dateOf(spend) })
    }
  }
  return { routeCount: routes.length, shownCount: shown.size, edgeCount: edges.size, findings }
}

export function describe(finding) {
  if (finding.rule === 'hunt-rhythm') {
    const loot = finding.loot.map(({ id, storyTime }) => id + ' ' + storyTime).join(', ')
    return finding.target + ' · ритм ' + finding.periodDays + ' д. даёт ' + finding.expectedDay + ', принят ' + loot
  }
  const { source, prevIndex, spend } = finding
  return source.id + ':' + prevIndex + ' (' + source.storyTime + ') → ' + spend.id + ' (' + spend.storyTime + ') · расход раньше источника'
}

export function auditCalendar({ data, huntDays, baseline }) {
  const dates = new Map(data.steps
    .filter((step) => !step.hidden)
    .map((step) => [step.id, parseUtc(step.storyTime, step.id)]))
  const ledger = new Map(data.ledger.map((tx) => [tx.txid, tx]))
  const transaction = (step) => {
    const tx = ledger.get(data.txids[step.id])
    assert(tx, step.id + ' · нет транзакции в ledger')
    return tx
  }
  const hunts = auditHunts({ data, huntDays, transaction, dates })
  const routes = auditRoutes({ data, transaction, dates })
  const known = []
  const unmatched = [...baseline]
  const errors = []
  for (const finding of [...hunts.findings, ...routes.findings]) {
    const index = unmatched.findIndex((item) => isDeepStrictEqual(item, finding))
    if (index < 0) errors.push('Новая несостыковка · ' + describe(finding))
    else known.push(...unmatched.splice(index, 1))
  }
  for (const item of unmatched) {
    errors.push('Запись больше не совпадает · ' + describe(item) + ' · если долг снят, удалите запись из quality/calendar/baseline.json')
  }
  if (errors.length) throw new Error(errors.join('\n'))

  return {
    rhythms: hunts.rhythms,
    routeCount: routes.routeCount,
    shownCount: routes.shownCount,
    edgeCount: routes.edgeCount,
    known,
  }
}
