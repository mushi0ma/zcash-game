import assert from 'node:assert/strict'

const number = target => Number(target.slice(-1))
const settled = phase => ['account', 'cash', 'defense', 'court', 'end'].includes(phase)

function snapshot(view, key) {
  const stage = view.hunt ? number(view.target.id) : settled(view.phase) ? 4 : 3
  const delegated = '{' + view.delegated.map(number).join(',') + '}'
  const promised = view.pact ? number(view.pact.target) : 0
  return [stage, delegated, promised, view.pact?.status ?? 'none', stage === 4 ? key : '-'].join('|')
}

export function checkPromise(state, { play, scene, InvalidAction }) {
  const { target, delegated, hunt } = scene(state)
  assert.deepEqual(hunt.offer, { kept: 15, broken: -20, penalty: 0.15 })
  const result = play(state, { type: 'pact' })
  const after = scene(result.state)
  const pact = { target: target.id, status: 'pending' }
  assert.deepEqual(after.pact, pact, 'PromiseGate: обязательство не появилось')
  assert.deepEqual(after.delegated, [...delegated, target.id])
  assert.deepEqual(result.state.wrong, state.wrong)
  assert.deepEqual(result.events, [
    { type: 'pact', ...pact }, { type: 'phase', phase: target.id === 'target1' ? 'hunt:target2' : 'receive' },
  ])
  assert.throws(() => play(result.state, { type: 'pact' }), InvalidAction, 'PromiseGate: второе обещание')
}

// Все восемь профилей проходят без промахов. До ответа ни ключ, ни бонус не действуют.
export function checkPactTurn(before, action, frame, session, key, { projectScene, recordPact }) {
  const { view, events, revision } = frame
  const promise = action.type === 'pact'
  const answer = before.phase === 'key'
  const pact = promise ? { target: before.target.id, status: 'pending' }
    : answer && before.pact ? { target: before.pact.target, status: key === 'refuse' ? 'broken' : 'kept' }
    : before.pact
  assert.deepEqual(view.pact, pact, 'Resolution: ' + before.phase)
  const visible = projectScene(view)
  assert.deepEqual(visible.pact, pact)
  if (view.hunt) assert.deepEqual(visible.hunt.offer, pact ? null : { kept: 15, broken: -20, penalty: 0.15 })
  if (before.decision) {
    const { cost } = before.decision.options.find(o => o.id === action.option)
    const quoted = !['receive', 'dest'].includes(before.phase)
    assert.deepEqual(cost, quoted ? { trust: view.trust, time: view.time } : undefined, 'Цена выбора: ' + before.phase)
  }
  const event = pact && (promise || answer) ? [{ type: 'pact', ...pact }] : []
  assert.deepEqual(events.filter(e => e.type === 'pact'), event)
  if (answer) {
    assert.deepEqual(events.slice(0, 2 + event.length), [
      { type: 'chose', decision: 'key', option: key }, ...event, { type: 'phase', phase: view.phase },
    ])
  }

  const trust = 50 + (settled(view.phase) ? { full: 30, incoming: -5, refuse: -30 }[key] : 0)
    + (pact?.status === 'kept' ? 15 : pact?.status === 'broken' ? -20 : 0)
    - (view.account === 'move' ? 50 : 0)
  assert.equal(view.trust, Math.max(0, Math.min(100, trust)), 'Доверие после ' + before.phase)
  assert.deepEqual(events.filter(e => e.type === 'trust'), before.trust === view.trust ? []
    : [{ type: 'trust', from: before.trust, to: view.trust }])
  const disclose = ['defense', 'court', 'end'].includes(view.phase) && key !== 'refuse'
  assert.equal(Boolean(view.revealed), disclose, 'DisclosureGate: ' + view.phase)

  if (before.phase === 'prologue') return
  const label = answer ? { full: 'Full', incoming: 'Incoming', refuse: 'Refuse' }[key]
    : { pattern: 'Pattern', delegate: 'Delegate', pact: 'Promise' }[action.type] ?? 'Other'
  const next = snapshot(view, key)
  recordPact(snapshot(before, key), next, label)
  if (view.hunt && pact) {
    const saved = session.export()
    assert.equal(session.dispatch({ type: 'pact' }, revision).reason, 'invalid-action')
    const duplicate = JSON.parse(saved)
    duplicate.actions.push(['pact'])
    assert.equal(session.restore(JSON.stringify(duplicate)).reason, 'invalid-save')
    assert.deepEqual(session.current(), { view, revision })
    assert.equal(session.export(), saved)
    recordPact(next, next, 'RejectRepeat')
  }
}
