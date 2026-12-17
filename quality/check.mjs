import { createHash } from 'node:crypto'
import { execFileSync, spawnSync } from 'node:child_process'
import { lstatSync, mkdirSync, readFileSync, readlinkSync, renameSync, writeFileSync } from 'node:fs'

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' })
function fingerprint() {
  const files = git('ls-files', '-z', '--cached', '--others', '--exclude-standard').split('\0').filter(Boolean).sort()
  const hash = createHash('sha256')
  for (const file of files) {
    const info = lstatSync(file, { throwIfNoEntry: false })
    if (!info?.isFile() && !info?.isSymbolicLink()) continue
    hash.update(file + '\0')
    const bytes = info.isSymbolicLink() ? readlinkSync(file) : readFileSync(file)
    hash.update(createHash('sha256').update(bytes).digest())
  }
  return hash.digest('hex')
}

mkdirSync('.quality', { recursive: true })
const report = {
  revision: git('rev-parse', 'HEAD').trim(),
  fingerprint: fingerprint(),
  source: 'recorded',
  steps: {},
}
function save() {
  const temp = '.quality/report-' + process.pid + '.json'
  writeFileSync(temp, JSON.stringify(report, null, 2) + '\n')
  renameSync(temp, '.quality/report.json')
}

const base = process.env.BASE_SHA
const commands = {
  lint: ['lint', ...(base ? ['--base', base] : [])],
  statusline: ['statusline'],
  calendar: ['calendar'],
  test: ['test', '--test-reporter=tap'],
  build: ['build'],
  fv: ['fv'],
  verify: ['verify'],
}
for (const [name, args] of Object.entries(commands)) {
  report.steps[name] = 'running'
  save()
  console.log('\n── ' + name)
  const run = spawnSync('pnpm', args, {
    env: { ...process.env, WALLETS_DIR: '/dev/null' },
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  if (run.error) {
    report.steps[name] = 'failed'
    save()
    throw run.error
  }
  if (name === 'test' && run.status === 0) {
    const count = key => Number(run.stdout.match(new RegExp('^# ' + key + ' (\\d+)$', 'm'))?.[1])
    report.tests = { passed: count('pass'), skipped: count('skipped') }
    if (!report.tests.passed || !Number.isFinite(report.tests.skipped)) throw new Error('Неполный TAP-отчёт')
    console.log('Успешно', report.tests.passed, '· пропущено', report.tests.skipped)
  } else {
    process.stdout.write(run.stdout)
  }
  if (name === 'calendar' && run.status === 0) report.calendar = JSON.parse(readFileSync('quality/calendar/baseline.json', 'utf8')).length
  if (name === 'fv' && run.status === 0) report.fv = JSON.parse(readFileSync('.quality/fv.json', 'utf8'))
  report.steps[name] = run.status === 0 ? 'passed' : 'failed'
  save()
  if (run.status !== 0) process.exit(run.status ?? 1)
}
if (report.fingerprint !== fingerprint() || report.revision !== git('rev-parse', 'HEAD').trim()) {
  throw new Error('Код изменился во время проверки. Повторите pnpm check')
}
report.complete = true
save()
