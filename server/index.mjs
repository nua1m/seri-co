import { openSales, throttle } from './sales.mjs'
import { publicLimits } from './public-demo.mjs'
import http from 'node:http'
import { gptHome, gptReady } from './preview.mjs'
import { mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openStore, validate } from './enquiries.mjs'
import { openChannel } from './chat/channel.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const port = Number(process.env.PORT || 4178)
const hosts = new Set(['127.0.0.1:' + port, 'localhost:' + port])
const origins = new Set(Array.from(hosts, (h) => 'http://' + h))
if (process.env.SERI_DEV === '1') origins.add('http://127.0.0.1:5173')
const published = process.env.SERI_PUBLIC_ORIGIN
if (published) {
  const site = new URL(published)
  if (
    site.protocol !== 'https:' ||
    site.origin !== published ||
    process.env.SERI_PROVIDER !== 'openai' ||
    process.env.NODE_ENV !== 'production' ||
    process.env.SERI_DEV === '1'
  )
    throw Error('Invalid public configuration')
  hosts.clear()
  origins.clear()
  hosts.add(site.host)
  origins.add(site.origin)
  process.env.OPENAI_API_KEY = readFileSync('/run/secrets/openai_key', 'utf8').trim()
  if (!process.env.OPENAI_API_KEY.startsWith('sk-')) throw Error('Missing project key')
}
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
}
const files = new Map()
const dist = join(root, 'dist')
for (const name of readdirSync(dist, { recursive: true, withFileTypes: false })) {
  const mime = types[extname(name)]
  if (!mime) continue
  const url = name === 'index.html' ? '/' : '/' + name.replaceAll('\\', '/')
  files.set(url, { mime, content: readFileSync(join(dist, name)) })
}
const testing = process.env.NODE_ENV === 'test'
const provider = testing ? 'offline' : process.env.SERI_PROVIDER || 'ollama'
const backup = !published && !testing && port === 4178 && provider !== 'openai'
const autoSelect = backup && !process.env.SERI_PROVIDER && process.env.SERI_DEV !== '1'
if (backup) {
  const home = files.get('/')
  home.content = Buffer.from(
    home.content.toString().replace('AI wedding &amp; event assistant', 'Offline FAQ assistant'),
  )
  files.set('/offline', home)
}
if (!testing) mkdirSync(join(root, '.data'), { recursive: true, mode: 0o700 })
const store = openStore(testing ? ':memory:' : join(root, '.data', 'studio.sqlite3'))
const limits = published && publicLimits(join(root, '.data', 'usage.sqlite3'))
const channel = openChannel(
  testing ? ':memory:' : join(root, '.data', 'chat.sqlite3'),
  limits
    ? async (...args) => {
        if (!limits.takeCall()) throw Error('Daily demo allowance reached')
        return fetch(...args)
      }
    : undefined,
)
const sales = openSales(join(root, '.data'), testing, published, channel.sales)
const allowRead = throttle(360, 3600)
const allowDesk = throttle(300, 1800)
if (published) {
  const cleanup = () => {
    store.expire()
    channel.expire()
  }
  cleanup()
  setInterval(cleanup, 3600000).unref()
}
const headers = {
  'Content-Security-Policy':
    "default-src 'none'; style-src 'self'; script-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Cache-Control': 'no-store',
}
let windowStart = Date.now(),
  submissions = 0
function excessive() {
  if (Date.now() - windowStart > 60000) {
    submissions = 0
    windowStart = Date.now()
  }
  return ++submissions > 30
}
export const server = http.createServer(
  { requestTimeout: 12000, headersTimeout: 6000, maxHeaderSize: 8192 },
  async (req, res) => {
    const respond = (code, payload = {}) => {
      res.writeHead(code, { ...headers, 'Content-Type': 'application/json' })
      res.end(JSON.stringify(payload))
    }
    try {
      if (!hosts.has(req.headers.host)) return respond(403)
      const path = req.url.split('?')[0]
      if (path === '/api/enquiries' || path === '/api/chat' || path === '/api/sales') {
        if (req.method !== 'POST') return respond(405)
        if (!origins.has(req.headers.origin)) return respond(403)
        if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') return respond(415)

        const chunks = []
        let bytes = 0
        for await (const chunk of req) {
          bytes += chunk.length
          if (bytes > 8192) return respond(413)
          chunks.push(chunk)
        }
        let parsed
        try {
          parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        } catch {
          return respond(400)
        }
        const ip = published ? req.headers['x-seri-ip'] : req.socket.remoteAddress
        if (path === '/api/sales') {
          if (!allowDesk(ip)) return respond(429)
          const [code, body] = await sales.handle(parsed, ip, req, res)
          return respond(code, body)
        }
        if (path === '/api/chat' && parsed?.read === true) {
          if (!allowRead(ip)) return respond(429)
        } else if (excessive() || (limits && !limits.allow(ip))) return respond(429)
        if (path === '/api/chat') {
          if (!testing && parsed?.simulateFailure !== undefined) return respond(422)
          if (parsed && !parsed.read && parsed.simulateFailure === undefined)
            parsed = { ...parsed, simulateFailure: false }
          const [status, result] = await channel.deliver(parsed, provider)
          if (
            parsed?.read &&
            result.events?.at(-1)?.id === req.headers['x-last-event'] &&
            result.events?.length
          )
            return respond(200, { unchanged: true })
          if (!testing && result.events) {
            return respond(status, {
              owner: result.owner,
              events: result.events.map(({ id, text, reply, received, sender }) => ({
                sender,
                id,
                text,
                reply,
                received,
              })),
            })
          }
          return respond(status, result)
        }
        const enquiry = validate(parsed)
        if (!enquiry) return respond(422)
        const status = store.save(enquiry)
        return respond(
          status,
          status === 409 ? {} : { reference: 'SC-' + enquiry.id.slice(0, 8).toUpperCase() },
        )
      }
      if (!['HEAD', 'GET'].includes(req.method)) return respond(405)
      if (autoSelect && path === '/' && (await gptReady())) {
        res.writeHead(302, { ...headers, Location: gptHome })
        return res.end()
      }
      const asset = files.get(['/sales', '/sales/'].includes(path) ? '/sales.html' : path)
      if (!asset) return respond(404)
      res.writeHead(200, {
        ...headers,
        'Content-Type': asset.mime,
        'Content-Length': asset.content.length,
        'Cache-Control': path.startsWith('/assets/')
          ? 'public, max-age=31536000, immutable'
          : 'no-cache',
      })
      res.end(req.method === 'HEAD' ? undefined : asset.content)
    } catch {
      if (!res.headersSent) respond(500)
      else res.destroy()
    }
  },
)
server.on('close', () => {
  if (limits) limits.close()
  sales.close()
  store.close()
  channel.close()
})
server.listen(port, published && process.env.SERI_INTERNAL !== '1' ? '0.0.0.0' : '127.0.0.1', () =>
  console.log('Seri & Co.  ' + (published || 'http://127.0.0.1:' + port)),
)
