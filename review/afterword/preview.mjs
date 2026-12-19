// Serve only the review material, credited artwork and typefaces on the local machine.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf', '.woff2': 'font/woff2' }
const port = Number(process.argv[2] || 5207)
createServer(async (req, res) => {
  if (!['GET','HEAD'].includes(req.method)) return res.writeHead(405).end()
  const path = req.url.split('?')[0]
  const file = path === '/' ? 'index.html' : path.slice(1)
  const artwork = /^public\/(hunt\/art\/[a-z0-9-]+\.png|hunt\/type\/[\w-]+\.(ttf|woff2)|assets\/casefall\/paper\.png)$/.test(file)
  if (!artwork && !['index.html','story.mjs','notes.mjs','review.mjs','review.css','examples.json'].includes(file)) return res.writeHead(404).end()
  try {
    const data = await readFile(new URL((artwork ? '../../' : './') + file, import.meta.url))
    res.writeHead(200, { 'Content-Type': mime[extname(file)], 'Content-Length': data.length,
      'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'" })
    res.end(req.method === 'HEAD' ? undefined : data)
  } catch { res.writeHead(404).end() }
}).listen(port,'127.0.0.1', function () { console.log('http://127.0.0.1:' + this.address().port + '/') })
