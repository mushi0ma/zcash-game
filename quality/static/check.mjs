import { execFileSync } from 'node:child_process'
import { lstatSync, readFileSync, realpathSync } from 'node:fs'
import { resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { fileURLToPath } from 'node:url'
import { debtRules, fixes, inspectSecretContents, inspectSecretPath, inspectSource } from './rules.mjs'

const root = realpathSync(fileURLToPath(new URL('../../', import.meta.url)))
const baselineFile = 'quality/static/baseline.json'
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
const entries = (output) => [...new Set(output.split('\0').filter(Boolean))]
const sourceFile = (file) => /^(?:(?:src|test)\/.*\.[cm]?[jt]sx?|vite\.config\.ts)$/u.test(file) && !file.startsWith('src/reveal/')
const debtKey = ({ rule, file }) => `${rule}:${file}`

function counts(findings) {
  const debt = findings.filter(({ rule }) => debtRules.has(rule))
  return Object.fromEntries([...Map.groupBy(debt, debtKey)].map(([key, sites]) => [key, sites.length]))
}

export function compareDebt(findings, baseline, maximum) {
  const observed = counts(findings)
  const problems = []
  const seen = new Map()
  for (const finding of findings) {
    const { rule, file, line } = finding
    const key = debtKey(finding)
    const count = (seen.get(key) ?? 0) + 1
    seen.set(key, count)
    if (!debtRules.has(rule) || count > (baseline[key] ?? 0)) {
      problems.push(`${file}:${line} [${rule}] ${fixes[rule]}`)
    }
  }
  for (const [key, limit] of Object.entries(baseline)) {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > (maximum[key] ?? 0)) {
      problems.push(`${baselineFile} [${key}] База выросла или повреждена. Верни лимит из сравниваемой ревизии.`)
    } else if (limit > (observed[key] ?? 0)) {
      problems.push(`${baselineFile} [${key}] Уменьши лимит до ${observed[key] ?? 0}. Удали запись, если нарушений больше нет.`)
    }
  }
  return problems
}

function worktreeFile(file) {
  const path = resolve(root, file)
  if (!lstatSync(path, { throwIfNoEntry: false })?.isFile() || realpathSync(path) !== path) return null
  return readFileSync(path)
}

export function shrinksCalendar(before, after) {
  const remaining = [...before]
  return after.every(item => {
    const index = remaining.findIndex(previous => isDeepStrictEqual(previous, item))
    if (index < 0) return false
    remaining.splice(index, 1)
    return true
  })
}

function check(base) {
  const revision = git('rev-parse', '--verify', '--end-of-options', `${base}^{commit}`).trim()
  const baseFiles = entries(git('ls-tree', '-r', '--name-only', '-z', revision))
  const baseFile = (file) => git('show', `${revision}:${file}`)
  const maximum = baseFiles.includes(baselineFile)
    ? JSON.parse(baseFile(baselineFile))
    : counts(baseFiles.filter(sourceFile).flatMap((file) => inspectSource(file, baseFile(file))))
  const baseline = JSON.parse(readFileSync(resolve(root, baselineFile), 'utf8'))

  const tracked = new Set(entries(git('ls-files', '-z', '--cached')))
  const untrackedSources = entries(git('ls-files', '-z', '--others', '--exclude-standard', '--', 'src', 'test', 'vite.config.ts')).filter(sourceFile)
  const findings = []
  const problems = []
  for (const file of new Set([...tracked, ...untrackedSources])) {
    const secretPath = inspectSecretPath(file)
    if (secretPath) {
      if (tracked.has(file)) problems.push(secretPath)
      continue
    }
    const bytes = worktreeFile(file)
    if (!bytes || bytes.includes(0)) continue
    const body = bytes.toString('utf8')
    if (tracked.has(file)) problems.push(...inspectSecretContents(file, body))
    if (sourceFile(file)) findings.push(...inspectSource(file, body))
  }

  const calendar = 'quality/calendar/baseline.json'
  if (baseFiles.includes(calendar) && !shrinksCalendar(JSON.parse(baseFile(calendar)), JSON.parse(readFileSync(resolve(root, calendar), 'utf8')))) {
    problems.push(calendar + ' · нельзя добавлять новые отклонения Р8. Исправьте даты или условия сценария.')
  }
  problems.push(...compareDebt(findings, baseline, maximum))
  if (problems.length) {
    for (const problem of problems) console.error(problem)
    process.exitCode = 1
    return
  }
  const debtCount = Object.values(baseline).reduce((sum, count) => sum + count, 0)
  console.log(`Статические проверки пройдены. Осталось нарушений в базе: ${debtCount}.`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  if (args.length && (args.length !== 2 || args[0] !== '--base')) {
    console.error('Запуск: node quality/static/check.mjs [--base <ревизия>]')
    process.exitCode = 1
  } else {
    check(args[1] ?? 'HEAD')
  }
}
