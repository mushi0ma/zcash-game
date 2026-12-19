import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Worker } from 'node:worker_threads'
import { checkCasefallGraph, reportCasefallControls } from './CasefallCheck.mjs'
import { checkHearingControls, checkHearingGraph, checkHiddenPair, checkIncomingMemo } from './HearingReplay.mjs'
import { checkReadingGraph, reportReadingControls } from './ReadingCheck.mjs'
import { checkReceiptsGraph } from './ReceiptsReplay.mjs'
import { checkWindowControls, checkWindowGraph } from './WindowReplay.mjs'
import { readGraph, replay } from './Replay.mjs'
import { checkReplayCaseGraph } from './ReplayCaseCheck.mjs'
import { checkRoundTrips, checkSessionGraph, checkStaleAfterReset, loadSession } from './SessionReplay.mjs'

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

function checkModel(scratch, jar, model, projection) {
  for (const extension of ['tla', 'cfg']) {
    const file = model + '.' + extension
    cpSync(new URL(file, import.meta.url), join(scratch, file))
  }
  run(process.env.JAVA || 'java', [
    '-XX:+UseParallelGC', '-cp', jar, 'tlc2.TLC', '-workers', '1', '-fp', '0', '-lncheck', 'final',
    '-config', model + '.cfg', '-dump', 'dot,actionlabels', model, model,
  ], scratch)
  return readGraph(readFileSync(join(scratch, model + '.dot'), 'utf8'), projection)
}

async function checkEngine(graph, boardGraph, pactGraph) {
  // 16 пар счётчиков ошибок независимы. Каждый worker берёт одно число ошибок первой охоты.
  const profiles = [
    [['pattern', 'pattern'], ['pact', 'pattern']],
    [['delegate', 'pattern'], ['pact', 'delegate']],
    [['pattern', 'delegate'], ['pattern', 'pact']],
    [['delegate', 'delegate'], ['delegate', 'pact']],
  ]
  const workers = profiles.map((pair, firstMisses) => new Worker(new URL('Replay.mjs', import.meta.url), {
    workerData: { root, edges: graph.edges, firstMisses, profiles: pair },
  }))
  const partitions = await Promise.all(workers.map((worker) => new Promise((resolve, reject) => {
    worker.once('message', resolve)
    worker.once('error', reject)
    worker.once('exit', (code) => reject(new Error('Replay завершился без результата, код ' + code)))
  }))).finally(() => Promise.all(workers.map((worker) => worker.terminate())))

  const boardAudit = [
    { boards: 4, pitches: 48, fewestMisses: 11, exits: 12, longest: 0 },
    { boards: 52, pitches: 1020, fewestMisses: 11, exits: 156, longest: 3 },
  ]
  assert.deepEqual(partitions[0].boards, boardAudit)
  assert.deepEqual(partitions[0].boardGraph, boardGraph, 'Различаются графы Board у TLC и движка')
  const seen = new Set(partitions.flatMap(({ seen }) => [...seen]))
  const actual = new Set(partitions.flatMap(({ actual }) => [...actual]))
  assert.deepEqual(seen, graph.states)
  assert.deepEqual(actual, graph.edges)
  const representatives = new Map()
  for (const partition of partitions) {
    for (const [model, actions] of partition.representatives) {
      if (!representatives.has(model)) representatives.set(model, actions)
    }
  }
  assert.deepEqual(new Set(representatives.keys()), graph.states)

  const rows = partitions.flatMap(({ rows }) => rows)
  assert.equal(rows.length, 16)
  const reference = rows[0]
  assert.equal(reference.size, 76)
  assert.deepEqual(partitions.flatMap(p => p.choices), profiles.flat().map(profile => ({ profile, routes: reference.size })))
  for (const field of ['states', 'edges']) {
    const actual = new Set(partitions.flatMap(p => [...p.pactGraph[field]]))
    assert.deepEqual(actual, pactGraph[field], 'Различаются графы Pact у TLC и сессии')
  }
  let trials = 0
  for (const routes of rows) {
    assert.deepEqual(routes, reference, 'Набор маршрутов и ответов суда изменился от числа ошибок')
    const count = [...routes.values()].reduce((sum, replies) => sum + replies.length, 0)
    assert.equal(count, 484, 'Число исходов суда для пары счётчиков ошибок')
    trials += count
  }
  assert.equal(trials, 7744)
  assert.deepEqual(new Set(partitions.flatMap(({ endings }) => [...endings])), new Set(['needless', 'full', 'partial', 'closed']))
  return {
    boards: boardGraph.states.size, exits: boardAudit.reduce((sum, row) => sum + row.exits, 0),
    routes: reference.size, choices: profiles.flat().length * reference.size, trials, representatives,
  }
}

function copyGame(copy) {
  mkdirSync(join(copy, 'src', 'cli'), { recursive: true })
  mkdirSync(join(copy, 'data'))
  cpSync(join(root, 'package.json'), join(copy, 'package.json'))
  for (const dir of ['src/core', 'src/game']) cpSync(join(root, dir), join(copy, dir), { recursive: true })
  cpSync(join(root, 'src/cli/data.ts'), join(copy, 'src/cli/data.ts'))
  for (const file of ['scenario.json', 'txids.json', 'ledger.json', 'cast.json', 'disclosures.json']) {
    cpSync(join(root, 'data', file), join(copy, 'data', file))
  }
}

async function checkEarlyDisclosure(scratch, edges) {
  const copy = join(scratch, 'early-disclosure')
  copyGame(copy)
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

async function checkPreviewControl(scratch, edges) {
  const copy = join(scratch, 'opened-preview')
  copyGame(copy)
  const engine = join(copy, 'src/game/engine.ts')
  const source = readFileSync(engine, 'utf8')
  const mask = "id: 'sealed-1', opened: false"
  assert.equal(source.split(mask).length, 2, 'Обновите контроль закрытой операции в прологе')
  writeFileSync(engine, source.replace(mask, "id: 'sealed-1', opened: true"))
  await assert.rejects(replay({ root: copy, edges, disclosureOnly: true }), {
    code: 'ERR_ASSERTION', message: /^PreviewGate: prologue/,
  })
}

async function checkContinueControl(scratch, edges) {
  const copy = join(scratch, 'missing-continue')
  copyGame(copy)
  const engine = join(copy, 'src/game/engine.ts')
  const source = readFileSync(engine, 'utf8')
  const button = 'canContinue: WATCH.includes(s.phase)'
  assert.equal(source.split(button).length, 2, 'Обновите контроль доступности продолжения')
  writeFileSync(engine, source.replace(button, "canContinue: s.phase !== 'hunt:target3' && WATCH.includes(s.phase)"))
  await assert.rejects(replay({ root: copy, edges, disclosureOnly: true }), {
    code: 'ERR_ASSERTION', message: /^ContinueGate: hunt:target3\|/,
  })
}

async function checkBoardControl(scratch, edges) {
  const copy = join(scratch, 'unproven-pair')
  copyGame(copy)
  const engine = join(copy, 'src/game/engine.ts')
  const source = readFileSync(engine, 'utf8')
  const guard = 'const proven = b.txs.some'
  assert.equal(source.split(guard).length, 2, 'Обновите контроль общего входа доски')
  writeFileSync(engine, source.replace(guard, 'const proven = true || b.txs.some'))
  await assert.rejects(replay({ root: copy, edges, firstMisses: 0 }), {
    code: 'ERR_ASSERTION', message: /^BoardEvidence:/,
  })
}

async function checkHuntControls(scratch, edges) {
  for (const [name, find, replace, message] of [
    ['lost-promise', 'next.pact = victim', 'delete next.pact', /^PromiseGate:/],
    ['lost-pattern', 'pattern: board.pattern', 'pattern: null', /^PatternGate:/],
    ['lost-delegate', 'next.delegated = [...(s.delegated ?? []), victim]', 'next.delegated = []', /^DelegateGate:/],
  ]) {
    const copy = join(scratch, name)
    copyGame(copy)
    const engine = join(copy, 'src/game/engine.ts')
    const source = readFileSync(engine, 'utf8')
    assert.equal(source.split(find).length, 2, 'Обновите отрицательный контроль ' + name)
    writeFileSync(engine, source.replace(find, replace))
    await assert.rejects(replay({ root: copy, edges, firstMisses: 0 }), { code: 'ERR_ASSERTION', message })
  }
}

async function checkIncomingControl(scratch) {
  const copy = join(scratch, 'false-incoming')
  copyGame(copy)
  const path = join(copy, 'data/disclosures.json')
  const both = JSON.parse(readFileSync(path, 'utf8'))
  const { accomplice_share: id } = JSON.parse(readFileSync(join(copy, 'data/txids.json'), 'utf8'))
  const sent = both.full.txs.find(tx => tx.txid === id).notes.find(n => n.direction === 'outgoing')
  assert(sent, 'Для проверки нужна исходящая записка сообщнику')
  both.incoming.txs.find(tx => tx.txid === id).notes.push({ ...sent, direction: 'incoming' })
  writeFileSync(path, JSON.stringify(both))
  await assert.rejects(loadSession(copy), { message: /^disclosures\.json: записка не относится к переводу счёта/ })
}

async function checkMissingOperation(scratch) {
  const copy = join(scratch, 'lost-operation')
  copyGame(copy)
  const path = join(copy, 'data/disclosures.json')
  const both = JSON.parse(readFileSync(path, 'utf8'))
  const { now_tog_stay_drop: id } = JSON.parse(readFileSync(join(copy, 'data/txids.json'), 'utf8'))
  const tx = both.full.txs.find(t => t.txid === id)
  assert(tx.notes.length && tx.notes.every(n => n.direction === 'internal'))
  tx.notes = []
  writeFileSync(path, JSON.stringify(both))
  await assert.rejects(loadSession(copy), { message: /^disclosures\.json: пропущена операция исходного счёта/ })
}

async function checkStaleControl(scratch) {
  const copy = join(scratch, 'stale-dispatch')
  copyGame(copy)
  const session = join(copy, 'src/game/session.ts')
  const source = readFileSync(session, 'utf8')
  const guard = "if (revision !== this.#revision) return this.#reject('stale')"
  assert.equal(source.split(guard).length, 2, 'Обновите отрицательный контроль под проверку ревизии в dispatch')
  writeFileSync(session, source.replace(guard, ''))
  const runtime = await loadSession(copy)
  assert.throws(() => checkStaleAfterReset(runtime), {
    code: 'ERR_ASSERTION',
    message: /^StaleTurn: ход со страницы до сброса/,
  })
}

const scratch = mkdtempSync(join(tmpdir(), 'zcash-fv-'))
try {
  const jar = findTlc()
  const gameGraph = checkModel(scratch, jar, 'Game', { labels: true })
  const pairs = new Set([...gameGraph.edges].map(e => e.replace(/ → (Play|Delegate) → /, ' → ')))
  assert.equal(gameGraph.states.size, 81, 'Число состояний Game')
  assert.equal(pairs.size, 109, 'Число различных пар состояний Game')
  assert.equal(gameGraph.edges.size, 115, 'Число размеченных переходов Game')
  const sessionGraph = checkModel(scratch, jar, 'Session', { fields: ['revision', 'history'], labels: true })
  assert.equal(sessionGraph.states.size, 13, 'Число состояний Session')
  assert.equal(sessionGraph.edges.size, 92, 'Число размеченных переходов Session')
  const boardGraph = checkModel(scratch, jar, 'Board', { fields: ['target', 'opened', 'linked'], labels: true })
  assert.equal(boardGraph.states.size, 56, 'Число состояний Board')
  assert.equal(boardGraph.edges.size, 200, 'Число размеченных переходов Board')
  const pactGraph = checkModel(scratch, jar, 'Pact', { fields: ['stage', 'delegated', 'promised', 'status', 'key'], labels: true })
  assert.equal(pactGraph.states.size, 36, 'Число состояний Pact')
  assert.equal(pactGraph.edges.size, 71, 'Число размеченных переходов Pact')
  const hearingGraph = checkModel(scratch, jar, 'Hearing', {
    fields: ['topic', 'pressed', 'exhibited', 'choice', 'replies', 'witness', 'trail'], labels: true,
  })
  assert.equal(hearingGraph.states.size, 441, 'Число состояний Hearing')
  assert.equal(hearingGraph.edges.size, 2049, 'Число размеченных переходов Hearing')
  checkHearingGraph(hearingGraph)
  checkHearingControls(hearingGraph)
  const windowGraph = checkModel(scratch, jar, 'Window', {
    fields: ['stage', 'checked', 'picked', 'committed', 'moves'], labels: true,
  })
  assert.equal(windowGraph.states.size, 7, 'Число состояний Window')
  assert.equal(windowGraph.edges.size, 14, 'Число размеченных переходов Window')
  checkWindowGraph(windowGraph)
  checkWindowControls(windowGraph)
  const runtime = await loadSession(root)
  const receiptsGraph = checkModel(scratch, jar, 'Receipts', { fields: ['a', 'b', 'c', 'kind'], labels: true })
  assert.equal(receiptsGraph.states.size, 29, 'Число состояний Receipts')
  assert.equal(receiptsGraph.edges.size, 145, 'Число размеченных переходов Receipts')
  checkReceiptsGraph(receiptsGraph, runtime)
  const replayCaseGraph = checkModel(scratch, jar, 'ReplayCase', {
    fields: ['route', 'origin', 'stage', 'key', 'reply', 'compared', 'writes'], labels: true,
  })
  assert.equal(replayCaseGraph.states.size, 48, 'Число состояний ReplayCase')
  assert.equal(replayCaseGraph.edges.size, 366, 'Число размеченных переходов ReplayCase')
  checkReplayCaseGraph(replayCaseGraph, runtime)
  const casefallGraph = checkModel(scratch, jar, 'Casefall', {
    fields: ['shot', 'stage', 'term', 'starts', 'closes', 'writes'], labels: true,
  })
  assert.equal(casefallGraph.states.size, 105, 'Число состояний Casefall')
  assert.equal(casefallGraph.edges.size, 308, 'Число размеченных переходов Casefall')
  await checkCasefallGraph(casefallGraph, scratch)
  const readingGraph = checkModel(scratch, jar, 'Reading', { fields: ['ended', 'page'], labels: true })
  assert.equal(readingGraph.states.size, 6, 'Число состояний Reading')
  assert.equal(readingGraph.edges.size, 36, 'Число размеченных переходов Reading')
  checkReadingGraph(readingGraph)
  checkHiddenPair(runtime)
  checkIncomingMemo(runtime)
  checkSessionGraph(runtime, sessionGraph)
  checkStaleAfterReset(runtime)
  const { boards, routes, trials, representatives, exits, choices } = await checkEngine(gameGraph, boardGraph, pactGraph)
  checkRoundTrips(runtime, representatives)
  await checkEarlyDisclosure(scratch, gameGraph.edges)
  await checkPreviewControl(scratch, gameGraph.edges)
  await checkStaleControl(scratch)
  await checkBoardControl(scratch, gameGraph.edges)
  await checkHuntControls(scratch, gameGraph.edges)
  await checkIncomingControl(scratch)
  await checkMissingOperation(scratch)
  await checkContinueControl(scratch, gameGraph.edges)
  const cache = join(root, '.quality')
  mkdirSync(cache, { recursive: true })
  writeFileSync(join(cache, 'fv.json'), JSON.stringify({
    states: gameGraph.states.size,
    edges: pairs.size,
    labeledEdges: gameGraph.edges.size,
    sessionStates: sessionGraph.states.size,
    sessionEdges: sessionGraph.edges.size,
    boardStates: boardGraph.states.size,
    boardEdges: boardGraph.edges.size,
    pactStates: pactGraph.states.size,
    pactEdges: pactGraph.edges.size,
    hearingStates: hearingGraph.states.size,
    hearingEdges: hearingGraph.edges.size,
    windowStates: windowGraph.states.size,
    windowEdges: windowGraph.edges.size,
    receiptsStates: receiptsGraph.states.size,
    receiptsEdges: receiptsGraph.edges.size,
    replayCaseStates: replayCaseGraph.states.size,
    replayCaseEdges: replayCaseGraph.edges.size,
    casefallStates: casefallGraph.states.size,
    casefallEdges: casefallGraph.edges.size,
    readingStates: readingGraph.states.size,
    readingEdges: readingGraph.edges.size,
  }) + '\n')
  console.log(`TLC 1.7.4 · Game: ${gameGraph.states.size} состояние, ${pairs.size} пар, ${gameGraph.edges.size} размеченных переходов · 11 проверок прошли`)
  console.log(`TLC 1.7.4 · Session: ${sessionGraph.states.size} состояний, ${sessionGraph.edges.size} размеченных перехода · 5 проверок прошли`)
  console.log(`TLC 1.7.4 · Board: ${boardGraph.states.size} состояний, ${boardGraph.edges.size} размеченных переходов · 7 проверок прошли`)
  console.log(`TLC 1.7.4 · Pact: ${pactGraph.states.size} состояний, ${pactGraph.edges.size} размеченный переход · 6 проверок прошли`)
  console.log(`TLC 1.7.4 · Hearing: ${hearingGraph.states.size} состояние, ${hearingGraph.edges.size} размеченных переходов · 8 проверок прошли`)
  console.log(`TLC 1.7.4 · Window: ${windowGraph.states.size} состояний, ${windowGraph.edges.size} размеченных переходов · 8 проверок прошли`)
  console.log(`TLC 1.7.4 · Receipts: ${receiptsGraph.states.size} состояний, ${receiptsGraph.edges.size} размеченных переходов · 7 проверок прошли`)
  console.log('Receipts · сверены все 97 656 префиксов длиной от 0 до 7 действий')
  console.log(`TLC 1.7.4 · ReplayCase: ${replayCaseGraph.states.size} состояний, ${replayCaseGraph.edges.size} размеченных переходов · 11 проверок прошли`)
  console.log(`TLC 1.7.4 · Casefall: ${casefallGraph.states.size} состояний, ${casefallGraph.edges.size} размеченных переходов · 11 проверок прошли`)
  console.log(`TLC 1.7.4 · Reading: ${readingGraph.states.size} состояний, ${readingGraph.edges.size} размеченных переходов · 8 проверок прошли`)
  console.log(`Движок · ${boards} досок, ${routes} маршрутов, ${trials} исхода суда`)
  console.log(`Охота · три выхода в ${exits} позициях без прежнего обещания с учётом ошибок, ${choices} маршрутов с судом и восстановлением`)
  console.log(`Сохранения · восстановлены представители ${representatives.size} состояния игры`)
  console.log('Отрицательный контроль · DisclosureGate обнаружил раннее раскрытие в account')
  console.log('Отрицательный контроль · PreviewGate обнаружил открытую операцию в прологе')
  console.log('Отрицательный контроль · исходящая записка у входящего ключа отклонена')
  console.log('Отрицательный контроль · потеря операции полного ключа обнаружена до суда')
  console.log('Отрицательный контроль · ContinueGate обнаружил потерю продолжения у третьей цели')
  console.log('Отрицательный контроль · BoardEvidence обнаружил связь без общего входа')
  console.log('Отрицательный контроль · PromiseGate обнаружил пропавшее обещание')
  console.log('Отрицательный контроль · PatternGate обнаружил пропавший образец')
  console.log('Отрицательный контроль · DelegateGate обнаружил потерю поручения')
  console.log('Отрицательный контроль · StaleTurn обнаружил принятый ход с ревизией до сброса')
  console.log('Отрицательный контроль · ExitReachable обнаружил потерю молчания после уточнения')
  console.log('Отрицательный контроль · OneReply обнаружил повторное подтверждение')
  console.log('Отрицательный контроль · Hearing обнаружил перестановку индексов возражений')
  console.log('Отрицательный контроль · DraftFields обнаружил исход спора в черновике')
  console.log('Отрицательный контроль · NotesPersist обнаружил потерю протокола после возврата')
  console.log('Отрицательный контроль · HiddenPair обнаружил возврат скрытой пары в проекцию')
  console.log('Отрицательный контроль · IncomingMemo обнаружил подмену входящей записки исходящей в проекции')
  console.log('Отрицательный контроль · WindowCommit обнаружил подмену канала при подтверждении')
  console.log('Отрицательный контроль · WindowContinue обнаружил двойной переход к AQYL')
  console.log('Отрицательный контроль · WindowLocal обнаружил отправку при просмотре условий')
  console.log('Отрицательный контроль · WindowCancel обнаружил отправку отменённого канала')
  console.log('Отрицательный контроль · Receipts обнаружил образец из двух квитанций')
  console.log('Отрицательный контроль · Receipts обнаружил потерю пары после промаха')
  console.log('Отрицательный контроль · Receipts обнаружил пропуск третьего нажатия на один чек')
  console.log('Отрицательный контроль · ReplayOrigin обнаружил подмену начальной сцены повтора')
  console.log('Отрицательный контроль · ReplayStale обнаружил возврат с устаревшего экрана')
  console.log('Отрицательный контроль · ReplayWrites обнаружил повторную запись тех же данных после защиты')
  console.log('Отрицательный контроль · ReplayGate обнаружил ранний показ исходного финала')
  console.log('Отрицательный контроль · ReplayOriginal обнаружил замену исходного финала результатом копии')
  reportCasefallControls()
  reportReadingControls()
} finally {
  rmSync(scratch, { recursive: true, force: true })
}
