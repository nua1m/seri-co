// Stable container entry point. A release cannot write the read-only build mount.
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createServer, request } from 'node:http'
import { setTimeout as wait } from 'node:timers/promises'
import { resolve } from 'node:path'

const root = resolve(process.argv[2] || '/delivery')
const port = Number(process.env.PORT || 4179)
let active,
  candidate,
  rejected,
  stopping = false
const workers = new Set()

function desired() {
  const revision = readFileSync(resolve(root, 'desired'), 'utf8').trim()
  if (!/^[a-f0-9]{40}$/.test(revision)) throw Error('Invalid release')
  return revision
}

function retire(worker) {
  if (!worker || worker.retiring) return
  worker.retiring = true
  if (!worker.requests) worker.child.kill()
  else setTimeout(() => worker.child.kill(), 55000).unref()
}

async function prepare(sha) {
  const ports = new Set([...workers].map((w) => w.port))
  let next = port + 1
  while (ports.has(next)) next++
  const child = spawn(process.execPath, ['server/index.mjs'], {
    cwd: resolve(root, 'builds', sha),
    env: { ...process.env, PORT: String(next), SERI_INTERNAL: '1' },
    stdio: ['ignore', 'inherit', 'inherit'],
    windowsHide: true,
  })
  const worker = { sha, child, port: next, requests: 0, alive: true }
  candidate = worker
  workers.add(worker)
  child.once('error', () => {
    worker.alive = false
  })
  child.once('close', () => {
    worker.alive = false
    workers.delete(worker)
    if (active === worker) active = undefined
  })
  for (let i = 0; i < 40 && worker.alive && !stopping; i++) {
    await wait(200)
    if (desired() !== sha) return
    try {
      const url = 'http://127.0.0.1:' + next
      const home = await probe(url)
      const script = home.match(/src="(\/assets\/index-[^"]+\.js)"/)?.[1]
      if (!home.includes('id="ask-seri"') || !script || !(await probe(url + script))) continue
      if (!worker.alive || desired() !== sha || stopping) return
      const previous = active
      active = worker
      candidate = undefined
      retire(previous)
      console.log('Serving', sha)
      return
    } catch {
      /* The child may still be starting. */
    }
  }
  rejected = sha
  console.error('Release failed readiness', sha)
}

function probe(url) {
  return new Promise((ok, fail) => {
    const host = process.env.SERI_PUBLIC_ORIGIN
      ? new URL(process.env.SERI_PUBLIC_ORIGIN).host
      : new URL(url).host
    const req = request(url, { headers: { host }, signal: AbortSignal.timeout(1500) }, (res) => {
      let body = ''
      res.setEncoding('utf8')
      res.on('data', (chunk) => {
        body += chunk
      })
      res.on('error', fail)
      res.on('end', () => (res.statusCode === 200 ? ok(body) : fail(Error('Probe failed'))))
    })
    req.on('error', fail)
    req.end()
  })
}

const front = createServer(
  { requestTimeout: 12000, headersTimeout: 6000, maxHeaderSize: 8192 },
  (req, res) => {
    const worker = active
    if (!worker) {
      res.writeHead(503).end()
      return
    }
    if (req.method === 'GET' && req.url === '/__release') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify({ sha: worker.sha }))
      return
    }
    worker.requests++
    const headers = { ...req.headers }
    delete headers.connection
    if (!process.env.SERI_PUBLIC_ORIGIN) headers.host = '127.0.0.1:' + worker.port
    const upstream = request(
      {
        hostname: '127.0.0.1',
        port: worker.port,
        path: req.url,
        method: req.method,
        headers,
        signal: AbortSignal.timeout(52000),
      },
      (response) => {
        res.writeHead(response.statusCode, response.headers)
        response.on('error', () => res.destroy())
        response.pipe(res)
      },
    )
    upstream.on('error', () => {
      if (!res.headersSent) res.writeHead(502)
      res.end()
    })
    res.on('close', () => {
      upstream.destroy()
      worker.requests--
      if (worker.retiring && !worker.requests) worker.child.kill()
    })
    req.pipe(upstream)
  },
)
front.listen(port, process.env.SERI_PUBLIC_ORIGIN ? '0.0.0.0' : '127.0.0.1')
for (const signal of ['SIGTERM', 'SIGINT'])
  process.on(signal, () => {
    stopping = true
    front.close()
    for (const worker of workers) worker.child.kill()
  })
while (!stopping) {
  try {
    const sha = desired()
    if (sha !== rejected) rejected = undefined
    if (sha !== active?.sha && sha !== rejected) await prepare(sha)
  } catch (err) {
    console.error('Release unavailable:', err.code ?? err.name)
  } finally {
    if (candidate) {
      retire(candidate)
      candidate = undefined
    }
  }
  await wait(500)
}
