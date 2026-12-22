import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const derive = promisify(scrypt)
const digest = (value) => createHash('sha256').update(value).digest('hex')
const seconds = 8 * 60 * 60

export function throttle(perMinute, total) {
  const clients = new Map()
  let minute, count
  return (ip) => {
    const window = Math.floor(Date.now() / 60000)
    if (minute !== window) {
      minute = window
      count = 0
      clients.clear()
    }
    if (++count > total) return false
    const n = (clients.get(ip) ?? 0) + 1
    clients.set(ip, n)
    return n <= perMinute
  }
}
export function openSales(folder, testing, published, desk) {
  const sessions = new DatabaseSync(testing ? ':memory:' : join(folder, 'sales.sqlite3'))
  sessions.exec(
    'PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,salt TEXT,expires INTEGER)',
  )
  const get = sessions.prepare('SELECT 1 FROM sessions WHERE token=? AND salt=? AND expires>?')
  const save = sessions.prepare('INSERT INTO sessions VALUES(?,?,?)')
  const remove = sessions.prepare('DELETE FROM sessions WHERE token=? OR expires<=? OR salt<>?')
  const allowLogin = throttle(6, 30)
  const cookie = (token, age) =>
    'seri_sales=' +
    token +
    '; HttpOnly; SameSite=Strict; Path=/api/sales; Max-Age=' +
    age +
    (published ? '; Secure' : '')
  const credentials = () => {
    try {
      const raw = testing
        ? process.env.SERI_TEST_VERIFIER
        : readFileSync(join(folder, 'sales-auth.json'), 'utf8')
      const { salt, hash } = JSON.parse(raw)
      if (/^[a-f0-9]{32}$/.test(salt) && /^[a-f0-9]{128}$/.test(hash)) return { salt, hash }
    } catch {
      /* Sales stays locked until configured. */
    }
  }
  let pending = 0
  return {
    close: () => sessions.close(),
    async handle(data, ip, req, res) {
      const token = digest(
        req.headers.cookie?.match(/(?:^|;\s*)seri_sales=([a-f0-9]{64})(?:;|$)/)?.[1] ?? '',
      )
      const cred = credentials()
      if (data?.action === 'login') {
        if (!allowLogin(ip) || pending >= 3) return [429, {}]
        if (!cred) return [503, {}]
        if (typeof data.password !== 'string' || data.password.length > 128) return [401, {}]
        pending++
        try {
          const actual = await derive(data.password, cred.salt, 64, {
            N: 32768,
            maxmem: 64 * 1024 * 1024,
          })
          if (
            !timingSafeEqual(actual, Buffer.from(cred.hash, 'hex')) ||
            cred.salt !== credentials()?.salt
          )
            return [401, {}]
          const newToken = randomBytes(32).toString('hex')
          remove.run(token, Date.now(), cred.salt)
          save.run(digest(newToken), cred.salt, Date.now() + seconds * 1000)
          res.setHeader('Set-Cookie', cookie(newToken, seconds))
          return [200, {}]
        } finally {
          pending--
        }
      }
      const authorized = !!cred && !!get.get(token, cred.salt, Date.now())
      if (data?.action === 'session') return [200, { authorized }]
      if (!authorized) return [401, {}]
      if (data?.action === 'logout') {
        remove.run(token, Date.now(), cred.salt)
        res.setHeader('Set-Cookie', cookie('', 0))
        return [200, {}]
      }
      if (!['list', 'reply', 'take'].includes(data?.action)) return [422, {}]
      return desk(data)
    },
  }
}
