import assert from 'node:assert/strict'
import { candidates, inspectPayment, theory } from '../../src/web/hunt/theory.ts'
import { checkPactTurn } from './PactReplay.mjs'

const victims = ['target1', 'target2']
const claims = ['Переписка с первой жертвой', 'Переписка со второй жертвой']

// Board.tla: только путь 14 → 24 исключает A2. Это ещё не третий платёж на A3.
function checkTheory(hunt, ready) {
  const label = a => hunt.labels.addresses[a]
  const versions = candidates(hunt)
  assert.deepEqual(versions.map(label), ['A2', 'A3'], 'TheoryGate: исходные версии')
  const [frequent, repeat] = versions.map(address => theory(hunt, address))
  const both = hunt.linked.length === 2
  assert.equal(frequent.kind, both ? 'excluded' : 'hypothesis', 'TheoryGate: преждевременное исключение')
  assert.deepEqual(frequent.chain.map(tx => tx.from.map(label).sort().join('+')),
    both ? ['A1+A4', 'A2+A4'] : [], 'TheoryGate: основание исключения')
  assert.equal(repeat.kind, ready ? 'supported' : 'hypothesis', 'TheoryGate: основание образца')
}

// Используем только видимые входы. Если все видимые пары подтверждены,
// у Тимура открываем A4 для второй пары или третьего повторного платежа.
export function patternPath(state, { scene, play, InvalidAction }) {
  const actions = []
  for (;;) {
    const { hunt, target } = scene(state)
    const thirdPayment = hunt.opened.some(a => ['A3', 'A4'].includes(hunt.labels.addresses[a]))
    const ready = target.id === 'target1' || (hunt.linked.length === 2 && thirdPayment)
    const board = [target.id, ...hunt.opened.map(a => hunt.labels.addresses[a])]
    assert.equal(hunt.pattern !== null, ready, 'PatternGate: ' + board)
    if (target.id === 'target2') checkTheory(hunt, ready)
    if (ready) {
      const { as, amount, txids } = hunt.pattern
      assert.deepEqual(hunt.pattern, { as, amount, txids }, 'Образец выдаёт лишние поля')
      assert.equal(new Set(txids).size, 3)
      const payments = hunt.txs.filter(tx => tx.to.some(o => o.address === as && o.value === amount))
      assert.deepEqual(txids, payments.map(tx => tx.txid), 'Основание образца должно быть видно')
      const sent = play(state, { type: 'pattern' })
      assert.deepEqual(sent.events, [
        { type: 'attack', target: target.id, result: 'ok' },
        { type: 'phase', phase: target.id === 'target1' ? 'hunt:target2' : 'receive' },
      ])
      assert.equal(sent.state.phase, target.id === 'target1' ? 'hunt:target2' : 'receive')
      assert.deepEqual(sent.state.wrong, state.wrong)
      assert.deepEqual(sent.state.delegated, state.delegated)
      return [...actions, { type: 'pattern' }]
    }

    assert.throws(() => play(state, { type: 'pattern' }), InvalidAction, 'PatternGate: преждевременная отправка')
    assert(actions.length < 3, 'PatternReachable: после трёх шагов образец всё ещё недоступен')
    const pair = hunt.txs.find(tx => tx.from.length === 2 &&
      !hunt.linked.some(link => tx.from.every(a => link.includes(a))))
    const action = pair ? { type: 'link', a: pair.from[0], b: pair.from[1] }
      : { type: 'open', address: hunt.linked.flat().find(a => !hunt.opened.includes(a)) }
    if (pair) assert.deepEqual(inspectPayment(hunt, pair.txid).link, action, 'TheoryGate: проверка общих входов')
    else {
      assert.equal(hunt.labels.addresses[action.address], 'A4')
      assert(hunt.txs.some(tx => inspectPayment(hunt, tx.txid).open.some(a => a.address === action.address)),
        'TheoryGate: нет выхода к недостающему платежу')
    }
    const next = play(state, action)
    assert.deepEqual(next.state.wrong, state.wrong)
    actions.push(action)
    state = next.state
  }
}

export function checkDelegate(before, after, scene) {
  const { target, delegated } = scene(before)
  const phase = target.id === 'target1' ? 'hunt:target2' : 'receive'
  assert.deepEqual(after.events, [
    { type: 'delegate', target: target.id }, { type: 'phase', phase },
  ], 'DelegateGate: поручение без письма')
  assert.equal(after.state.phase, phase)
  assert.deepEqual(after.state.wrong, before.wrong)
  assert.deepEqual(scene(after.state).delegated, [...delegated, target.id], 'DelegateGate: история поручений')
}

function checkEvidence(view, delegated, wrong) {
  assert.deepEqual(view.delegated, delegated)
  const reasons = view.graph.links.flatMap(l => l.reasons)
  for (const [i, text] of claims.entries()) {
    const mistakes = wrong[victims[i]].length
    const expected = !mistakes && delegated.includes(victims[i]) ? [] : [0.5 + 0.1 * mistakes]
    assert.deepEqual(reasons.filter(r => r.text === text).map(r => r.weight), expected, text)
  }
  const base = view.trust < 40 ? 0.75 : 0.5
  const ordinary = delegated.length - Number(Boolean(view.pact))
  const weight = Math.min(1, base + 0.1 * ordinary + (view.pact?.status === 'broken' ? 0.15 : 0))
  const actual = reasons.find(r => r.text === 'Показания сообщника')?.weight
  assert(actual <= 1 && Math.abs(actual - weight) < 1e-12, 'Неверный вес показаний сообщника')
}

// Одно и два неверных письма до поручения оставляют след в деле.
export function checkPriorLetters(prefix, { play, scene }, promise = false) {
  const delegated = prefix.phase === 'hunt:target1' ? victims : ['target2']
  let state = prefix
  for (const target of delegated) {
    assert.equal(scene(state).target.id, target)
    const type = promise && state === prefix ? 'pact' : 'delegate'
    state = play(state, { type }).state
  }
  for (const option of ['same', null, 'drop', 'public', 'refuse']) {
    state = play(state, option ? { type: 'choose', option } : { type: 'continue' }).state
  }
  assert.equal(state.phase, 'defense')
  if (promise) {
    assert.deepEqual(scene(state).pact, { target: delegated[0], status: 'broken' })
    assert.equal(scene(state).trust, 0)
  }
  checkEvidence(scene(state), delegated, prefix.wrong)
}

// Восемь сочетаний способов пройти охоту. Обещание можно дать только один раз.
// Ответ защиты здесь фиксирован. Полный перебор возражений остаётся в основном replay.
export function checkChoiceRoutes(profile, routes, runtime) {
  const { data, Session, play, first } = runtime
  const delegated = victims.filter((_, i) => profile[i] !== 'pattern')
  let state = first
  const start = [{ type: 'continue' }]
  for (const type of profile) {
    const path = type === 'pattern' ? patternPath(state, runtime) : [{ type }]
    for (const action of path) {
      state = play(state, action).state
      start.push(action)
    }
  }
  assert.equal(state.phase, 'receive')
  const exits = profile.map(type => [type])
  for (const route of routes.keys()) {
    const session = new Session(data)
    const choices = JSON.parse(route)
    let frame = session.current()
    assert.equal(frame.view.pact, null)
    function take(action) {
      const before = frame.view
      frame = session.dispatch(action, frame.revision)
      assert.equal(frame.recorded, true, route)
      checkPactTurn(before, action, frame, session, choices.key, runtime)
      if (action.type === 'pact') {
        const restored = new Session(data)
        assert.deepEqual(restored.restore(session.export()), { accepted: true, revision: 1, events: [], view: frame.view })
      }
    }
    for (const action of start) take(action)
    for (const [phase, option] of Object.entries(choices)) {
      if (frame.view.phase === 'hunt:target3') take({ type: 'continue' })
      assert.equal(frame.view.phase, phase)
      take({ type: 'choose', option })
    }
    assert.equal(frame.view.phase, 'defense')
    checkEvidence(frame.view, delegated, state.wrong)
    take({ type: 'dispute', id: null })
    take({ type: 'continue' })
    assert.equal(frame.view.phase, 'end')
    assert.equal(frame.view.yearsWithoutDispute, frame.view.verdict.years)
    const saved = session.export()
    const { actions, version } = JSON.parse(saved)
    assert.equal(version, 2)
    assert.deepEqual(actions.filter(([type]) => ['attack', 'delegate', 'pattern', 'pact'].includes(type)), exits)
    const restored = new Session(data)
    assert.deepEqual(restored.restore(saved), { accepted: true, revision: 1, events: [], view: frame.view }, route)
    assert.equal(restored.export(), saved)
  }
  return { profile, routes: routes.size }
}
