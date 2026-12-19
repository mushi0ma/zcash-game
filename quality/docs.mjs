// Check the relative Markdown links used by this repository against Git, not a local checkout's extra files.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { posix as path } from 'node:path'

const files = (...args) => execFileSync('git', ['ls-files', '-z', ...args], { encoding: 'utf8' }).split('\0').filter(Boolean)
const tracked = new Set(files())
const docs = new Map()
const problems = files('--cached', '--ignored', '--exclude-per-directory=.gitignore').map(file => 'Tracked but ignored: ' + file)
for (const file of tracked) {
  if (!file.endsWith('.md')) continue
  const text = readFileSync(file, 'utf8').replace(/^```[^\n]*\n[\s\S]*?^```/gm, '')
  const anchors = new Set()
  for (const [, title] of text.matchAll(/^#{1,6} +(.+)$/gm)) {
    const slug = title.trim().toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, '').replaceAll(' ', '-')
    anchors.add(slug)
  }
  docs.set(file, { text, anchors })
}

let checked = 0
for (const [file, { text }] of docs) {
  for (const [, link] of text.matchAll(/\[[^\]\n]*\]\(([^)\s]+)\)/g)) {
    if (/^(https?:|mailto:)/i.test(link)) continue
    const [name, fragment] = decodeURIComponent(link).split('#')
    const target = name ? path.join(path.dirname(file), name).replace(/\/$/, '') : file
    const exists = tracked.has(target) || [...tracked].some(item => item.startsWith(target + '/'))
    if (!exists || (fragment && !docs.get(target)?.anchors.has(fragment))) problems.push(file + ' → ' + link)
    checked++
  }
}
if (problems.length) throw Error(problems.join('\n'))
console.log(docs.size + ' Markdown files, ' + checked + ' local links')
