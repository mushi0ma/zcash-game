import { posix } from 'node:path'
import ts from 'typescript'

export const fixes = {
  'workaround-comment': 'Устрани причину обхода или закрепи внешнее ограничение типом или проверкой.',
  timer: 'Дождись события или выведи состояние интерфейса из данных.',
  'silent-catch': 'Обработай ожидаемую ошибку или сообщи о сбое.',
  suppression: 'Исправь причину ошибки проверки и убери директиву.',
  any: 'Укажи тип или разбери значение unknown на входе.',
  'import-boundary': 'Загружай игровые данные в загрузчике и получай разрешённые сведения через View. Домен зависит только от доменных модулей.',
}

export const debtRules = new Set(['workaround-comment', 'timer', 'silent-catch'])
const workaround = /(?<![\p{L}\p{N}_])(?:костыл\p{L}*|хак(?:а|у|е|ом|и|ов)?|hack|workaround|временно|на всякий случай|не трогать|не удалять|не менять без|TODO|FIXME|XXX|do not (?:remove|touch|change)|fine for now|too risky)(?![\p{L}\p{N}_])/iu
const suppression = /\b(?:eslint-disable(?:-next-line|-line)?|oxlint-disable(?:-next-line|-line)?|biome-ignore(?:-all|-start|-end)?|tslint:disable(?:-next-line|-line)?)\b|@ts-(?:ignore|expect-error|nocheck)\b/u
const timers = new Set(['setTimeout', 'setInterval', 'requestAnimationFrame'])
const timerGlobals = new Set(['window', 'globalThis', 'self'])
const getters = new Set(['require', 'fetch'])

// Служебная проверка вызывает суд напрямую. Существующий CLI читает справочники движка.
const existingClientImports = new Map([
  ['src/web/debug.ts', new Set(['src/game/sandbox'])],
  ['src/web/game-save.ts', new Set(['src/game/legacy'])],
  ['src/web/check.ts', new Set(['src/game/court', 'src/game/scenes'])],
  ['src/cli/play.ts', new Set(['src/game/content'])],
])
const loaders = new Set(['src/cli/data.ts', 'src/web/data.ts'])

function forbiddenImport(file, specifier) {
  const path = specifier.split(/[?#]/u)[0]
  const target = path.startsWith('.') ? posix.normalize(posix.join(posix.dirname(file), path)) : path.replace(/^\//u, '')
  if (file.startsWith('src/core/')) return !target.startsWith('src/core/')
  if (file.startsWith('src/game/')) return !/^src\/(?:core|game)\//u.test(target)
  if (!file.startsWith('src/')) return false

  const module = target.replace(/\.[cm]?[jt]sx?$/u, '')
  if (loaders.has(file) && module === 'src/game/dataset') return false
  if (existingClientImports.get(file)?.has(module)) return false
  if (/^src\/(?:core|game)\//u.test(module)) {
    return !['src/core/types', 'src/game/engine', 'src/game/session'].includes(module)
  }
  if (/^(?:data|src\/reveal)\//u.test(target)) return !loaders.has(file)
  if (module === 'src/web/check' || module === 'src/web/sound-page') return true
  return !file.startsWith('src/cli/') && /^(?:src\/cli\/|node:)/u.test(target)
}

function importsOf(node) {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return [node.moduleSpecifier]
  if (ts.isExternalModuleReference(node)) return [node.expression]
  if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) return [node.argument.literal]
  if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'URL') {
    return [node.arguments?.[0]]
  }
  if (!ts.isCallExpression(node)) return []
  const callee = node.expression
  if (callee.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(callee) && getters.has(callee.text))) {
    return [node.arguments[0]]
  }
  if (ts.isPropertyAccessExpression(callee) && ts.isMetaProperty(callee.expression) && callee.name.text === 'glob') {
    const pattern = node.arguments[0]
    return pattern && ts.isArrayLiteralExpression(pattern) ? pattern.elements : [pattern]
  }
  return []
}

export function inspectSource(file, body) {
  const source = ts.createSourceFile(file, body, ts.ScriptTarget.Latest, true)
  const findings = []
  const report = (rule, pos) => findings.push({ file, rule, line: source.getLineAndCharacterOfPosition(pos).line + 1 })
  const comments = new Map()

  function visit(node) {
    if (ts.isJSDoc(node)) return
    const children = node.getChildren(source)
    if (!children.length) {
      for (const range of ts.getLeadingCommentRanges(body, node.pos) ?? []) comments.set(range.pos, range.end)
      for (const range of ts.getTrailingCommentRanges(body, node.end) ?? []) comments.set(range.pos, range.end)
    }
    if (node.kind === ts.SyntaxKind.AnyKeyword) report('any', node.getStart(source))
    if (ts.isCatchClause(node) && !node.block.statements.length) report('silent-catch', node.getStart(source))

    if (ts.isCallExpression(node)) {
      const callee = node.expression
      const property = ts.isPropertyAccessExpression(callee) ? callee.name.text : undefined
      const receiver = property && callee.expression
      const globalTimer = property && ts.isIdentifier(receiver) && timerGlobals.has(receiver.text) && timers.has(property)
      if (globalTimer || (ts.isIdentifier(callee) && timers.has(callee.text))) report('timer', node.getStart(source))

      const handler = node.arguments[0]
      if (property === 'catch' && handler && (ts.isArrowFunction(handler) || ts.isFunctionExpression(handler))) {
        const action = handler.body
        if ((ts.isBlock(action) && !action.statements.length) || (ts.isIdentifier(action) && action.text === 'undefined')) {
          report('silent-catch', node.getStart(source))
        }
      }
    }

    for (const ref of importsOf(node)) {
      if (ref && ts.isStringLiteralLike(ref) && forbiddenImport(file, ref.text)) {
        report('import-boundary', ref.getStart(source))
      }
    }
    for (const child of children) visit(child)
  }

  visit(source)
  for (const [pos, end] of comments) {
    const comment = body.slice(pos, end)
    if (suppression.test(comment)) report('suppression', pos)
    else if (workaround.test(comment) || /^\s*IMPORTANT\s*[:!]/imu.test(comment.slice(2))) report('workaround-comment', pos)
  }
  return findings.sort((a, b) => a.line - b.line)
}

const secretPath = /(?:^|\/)(?:wallets?(?:\/|$)|(?:\.env[^/]*|keys\.toml|accounts\.json|(?:seed|mnemonic)s?\.[^/]+)$)|\.(?:age\.txt|sqlite(?:3)?|ufvk|uivk|usk|key|p12|pfx)$/iu
const secretValues = {
  'ключ Zcash': /\b(?:uview|uivk|secret-extended-key-(?:main|test|regtest)|usk)(?:test|regtest)?1[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{32,}\b/iu,
  'закрытый ключ PEM': /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/u,
  'учётные данные': /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|(?:AKIA|ASIA)[A-Z0-9]{16})\b/u,
  'сид-фраза': /\b(?:mnemonic|seed[-_ ]phrase|recovery[-_ ]phrase)["']?\s*[:=]\s*["']?(?:[a-z]{2,12}[ \t]+){11}[a-z]{2,12}\b/iu,
}

export function inspectSecretPath(file) {
  if (!secretPath.test(file)) return null
  const safeFile = Object.values(secretValues).some((pattern) => pattern.test(file)) ? '<скрытое имя файла>' : file
  return `${safeFile} [секрет] Убери файл с учётными данными из Git.`
}

export function inspectSecretContents(file, body) {
  const safeFile = Object.values(secretValues).some((pattern) => pattern.test(file)) ? '<скрытое имя файла>' : file
  const findings = []
  if (safeFile !== file) findings.push(`${safeFile} [секрет] Убери значение секрета из имени файла.`)
  for (const [kind, pattern] of Object.entries(secretValues)) {
    const pos = body.search(pattern)
    if (pos >= 0) {
      const line = body.slice(0, pos).split('\n').length
      findings.push(`${safeFile}:${line} [секрет] Убери ${kind} из файла в Git.`)
    }
  }
  return findings
}
