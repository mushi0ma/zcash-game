import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { HUNT_DAYS } from '../../src/game/content.ts'
import { auditCalendar, describe } from './audit.mjs'

process.env.WALLETS_DIR = '/dev/null'
const { loadData, source } = await import('../../src/cli/data.ts')
assert.equal(source, 'recorded')
const baseline = JSON.parse(readFileSync(new URL('baseline.json', import.meta.url), 'utf8'))

try {
  const report = auditCalendar({ data: loadData(), huntDays: HUNT_DAYS, baseline })
  console.log(`Календарь Р8 · ${report.routeCount} веток, ${report.shownCount} шага, ${report.edgeCount} зависимостей · долг: ${report.known.length}`)
  for (const finding of report.known) console.log(describe(finding))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
