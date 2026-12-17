import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Worker } from 'node:worker_threads'
import { readGraph, replay } from './Replay.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const toolUrl = 'https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar'
const toolSha = '936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88'

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8' })
  if (result.error) throw result.error
  if (result.status !== 0) {
    throw new Error([command + ' завершился с кодом ' + (result.status ?? result.signal), result.stdout, result.stderr]
      .filter(Boolean).join('\n').trimEnd())
  }
  return result.stdout
}

function checkSha(path) {
  const sha = createHash('sha256').update(readFileSync(path)).digest('hex')
  assert.equal(sha, toolSha, 'SHA-256 TLC 1.7.4 не совпадает у ' + path)
}

function findTlc() {
  if (process.env.TLA2TOOLS) {
    const path = resolve(process.env.TLA2TOOLS)
    checkSha(path)
    return path
  }

  const cache = join(root, '.quality')
  const jar = join(cache, 'tla2tools-1.7.4.jar')
  if (existsSync(jar)) {
    checkSha(jar)
    return jar
  }

  mkdirSync(cache, { recursive: true })
  const download = mkdtempSync(join(cache, 'tlc-'))
  try {
    const path = join(download, 'tla2tools.jar')
    run('curl', ['--fail', '--silent', '--show-error', '--location', '--max-time', '60', '--output', path, toolUrl], root)
    checkSha(path)
    renameSync(path, jar)
    return jar
  } finally {
    rmSync(download, { recursive: true, force: true })
  }
}

function checkModel(scratch, jar) {
  for (const name of ['Game.tla', 'Game.cfg']) {
    cpSync(new URL(name, import.meta.url), join(scratch, name))
  }
  run(process.env.JAVA || 'java', [
    '-XX:+UseParallelGC', '-cp', jar, 'tlc2.TLC', '-workers', '1', '-fp', '0', '-lncheck', 'final',
    '-config', 'Game.cfg', '-dump', 'dot,actionlabels', 'graph', 'Game',
  ], scratch)
  const graph = readGraph(readFileSync(join(scratch, 'graph.dot'), 'utf8'))
  assert.equal(graph.states.size, 81, 'Число состояний TLC')
  assert.equal(graph.edges.size, 109, 'Число различных переходов TLC')
  return graph
}

async function checkEngine(graph) {
  // 16 пар счётчиков ошибок независимы. Каждый worker берёт одно число ошибок первой охоты.
  const workers = [0, 1, 2, 3].map((firstMisses) => new Worker(new URL('Replay.mjs', import.meta.url), {
    workerData: { root, edges: graph.edges, firstMisses },
  }))
  const partitions = await Promise.all(workers.map((worker) => new Promise((resolve, reject) => {
    worker.once('message', resolve)
    worker.once('error', reject)
    worker.once('exit', (code) => reject(new Error('Replay завершился без результата, код ' + code)))
  }))).finally(() => Promise.all(workers.map((worker) => worker.terminate())))

  const boardAudit = [
    { boards: 4, pitches: 48, fewestMisses: 11 },
    { boards: 52, pitches: 1020, fewestMisses: 11 },
  ]
  assert.deepEqual(partitions[0].boards, boardAudit)
  const seen = new Set(partitions.flatMap(({ seen }) => [...seen]))
  const actual = new Set(partitions.flatMap(({ actual }) => [...actual]))
  assert.deepEqual(seen, graph.states)
  assert.deepEqual(actual, graph.edges)

  const rows = partitions.flatMap(({ rows }) => rows)
  assert.equal(rows.length, 16)
  const reference = rows[0]
  assert.equal(reference.size, 76)
  let trials = 0
  for (const routes of rows) {
    assert.deepEqual(routes, reference, 'Набор маршрутов и ответов суда изменился от числа ошибок')
    const count = [...routes.values()].reduce((sum, replies) => sum + replies.length, 0)
    assert.equal(count, 484, 'Число исходов суда для пары счётчиков ошибок')
    trials += count
  }
  assert.equal(trials, 7744)
  assert.deepEqual(new Set(partitions.flatMap(({ endings }) => [...endings])), new Set(['needless', 'full', 'partial', 'closed']))
  return { boards: boardAudit.reduce((sum, row) => sum + row.boards, 0), routes: reference.size, trials }
}

async function checkEarlyDisclosure(scratch, edges) {
  const copy = join(scratch, 'early-disclosure')
  mkdirSync(join(copy, 'src', 'cli'), { recursive: true })
  mkdirSync(join(copy, 'data'))
  cpSync(join(root, 'package.json'), join(copy, 'package.json'))
  for (const dir of ['src/core', 'src/game']) cpSync(join(root, dir), join(copy, dir), { recursive: true })
  cpSync(join(root, 'src/cli/data.ts'), join(copy, 'src/cli/data.ts'))
  for (const file of ['scenario.json', 'txids.json', 'ledger.json', 'cast.json', 'disclosures.json']) {
    cpSync(join(root, 'data', file), join(copy, 'data', file))
  }

  const engine = join(copy, 'src/game/engine.ts')
  const source = readFileSync(engine, 'utf8')
  const guard = 'revealed: over && '
  assert.equal(source.split(guard).length, 2, 'Обновите отрицательный контроль под условие раскрытия в view')
  writeFileSync(engine, source.replace(guard, 'revealed: '))
  await assert.rejects(replay({ root: copy, edges, disclosureOnly: true }), {
    code: 'ERR_ASSERTION',
    actual: true,
    expected: false,
    message: /^DisclosureGate: account\|0\|together\|full\|/,
  })
}

const scratch = mkdtempSync(join(tmpdir(), 'zcash-fv-'))
try {
  const graph = checkModel(scratch, findTlc())
  const { boards, routes, trials } = await checkEngine(graph)
  await checkEarlyDisclosure(scratch, graph.edges)
  console.log(`TLC 1.7.4 · ${graph.states.size} состояние, ${graph.edges.size} переходов · 8 проверок прошли`)
  console.log(`Движок · ${boards} досок, ${routes} маршрутов, ${trials} исхода суда`)
  console.log('Отрицательный контроль · DisclosureGate обнаружил раннее раскрытие в account')
} finally {
  rmSync(scratch, { recursive: true, force: true })
}
