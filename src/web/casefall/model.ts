import type { GameData, SceneView } from '../../game/engine.ts'
import { money } from '../hunt/letter.ts'
import type { Language } from '../i18n.ts'
import { memoTranslations } from '../trial-text.ts'

type Charge = NonNullable<SceneView['verdict']>['charges'][number]
type Hunt = NonNullable<SceneView['hunt']>
export type Slip = { serial: string; day: string; time: string; from: string; to: string; amount: string }
export type Motion =
  | { kind: 'verdict'; years: number; kept: number; key: NonNullable<SceneView['access']>; previous: boolean
      charges: (Pick<Charge, 'id' | 'status'> & { struck: boolean })[]
      amounts: [string, string]; days: [string, string] }
  | { kind: 'underline'; receipts: [Slip, Slip] }
  | { kind: 'ink'; key: 'incoming' | 'full'; previous: boolean; amount: string; lines: [string, string] }
  | { kind: 'glass' }

function day(iso: string) {
  return iso.slice(0, 10).split('-').reverse().join('.')
}

/** Only a matching pair requested on Marat's desk. Preserve the order the player chose. */
export function matchedReceipts(hunt: Hunt, picks: readonly string[], language: Language): Motion | null {
  if (picks.length !== 2 || picks[0] === picks[1]) return null
  const pair = picks.map(id => hunt.txs.find(tx => tx.txid === id))
  const [a, b] = pair
  if (!a || !b || a.to.length !== 1 || b.to.length !== 1 ||
      a.to[0].address !== b.to[0].address || a.to[0].value !== b.to[0].value) return null

  function slip(tx: Hunt['txs'][number]): Slip {
    const { addresses, transactions } = hunt.labels
    const at = new Date(tx.at * 1000).toISOString()
    return {
      serial: transactions[tx.txid], day: day(at), time: at.slice(11, 16) + ' UTC',
      from: tx.from.map(address => addresses[address]).join(' + '), to: addresses[tx.to[0].address],
      amount: money(tx.to[0].value, language),
    }
  }
  return { kind: 'underline', receipts: [slip(a), slip(b)] }
}

/** Read the selected projection only. An outgoing memo is never a substitute. */
export function incomingNote(frame: SceneView, language: Language): Motion | null {
  if (frame.mode !== 'revealed' || !frame.canReveal || !frame.access || frame.access === 'refuse') return null
  const wallet = frame.graph.nodes.find(n => n.kind === 'wallet' && n.person === 'player')
  if (!wallet) return null
  const payment = frame.graph.payments.find(p => p.source === 'key' && p.to === wallet.id && p.memo)
  if (!payment?.memo) return null
  const text = language === 'en' ? memoTranslations.get(payment.memo) : payment.memo
  if (!text) return null
  const split = text.search(/(?<=[.!?])\s/u)
  if (split < 1) return null
  return {
    kind: 'ink', key: frame.access, previous: frame.account === 'move',
    amount: money(payment.value, language), lines: [text.slice(0, split), text.slice(split + 1)],
  }
}

export type Episode = { txid: string; when: string; victim: 'target1' | 'target2' }

export function publicEpisodes(data: Pick<GameData, 'steps' | 'txids'>) {
  const episodes: Episode[] = []
  for (const step of data.steps) {
    if (step.kind !== 'tsend') continue
    for (const victim of ['target1', 'target2'] as const) {
      if (step.when.includes('robbed:' + victim)) episodes.push({ txid: data.txids[step.id], when: step.storyTime, victim })
    }
  }
  return episodes
}

/** Dates are story dates. The amount must come from a public payment in this case. */
export function pronouncement(frame: SceneView, episodes: Episode[], language: Language): Motion | null {
  const { verdict, access, challenged } = frame
  if (frame.phase !== 'court' || !verdict || !access) return null
  const payments = frame.graph.payments.filter(p => p.source === 'public')
  function receipt(victim: Episode['victim']) {
    for (const e of episodes) {
      if (e.victim !== victim) continue
      const payment = payments.find(p => p.txid === e.txid)
      if (payment) return { day: day(e.when), amount: money(payment.value, language) }
    }
    return null
  }
  const first = receipt('target1'), second = receipt('target2')
  if (!first || !second) return null
  return {
    kind: 'verdict', years: verdict.years, kept: verdict.money.kept, key: access, previous: frame.account === 'move',
    days: [first.day, second.day], amounts: [first.amount, second.amount],
    charges: verdict.charges.map(({ id, status }) => ({ id, status, struck: challenged?.weakened.includes(id) ?? false })),
  }
}
