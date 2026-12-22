import { DatabaseSync } from 'node:sqlite'
import { isIP } from 'node:net'

// Called only behind the dedicated proxy. Its header replaces any client-supplied value.
export function publicLimits(file) {
  const db = new DatabaseSync(file)
  db.exec('CREATE TABLE IF NOT EXISTS usage(day TEXT PRIMARY KEY, calls INTEGER NOT NULL)')
  const count = db.prepare(`INSERT INTO usage VALUES(date('now'),1)
    ON CONFLICT(day) DO UPDATE SET calls=calls+1 WHERE calls < 150`)
  const clients = new Map()
  let minute = 0
  return {
    allow(ip, now = Date.now()) {
      if (typeof ip !== 'string' || !isIP(ip)) return false
      if (minute !== Math.floor(now / 60000)) {
        minute = Math.floor(now / 60000)
        clients.clear()
      }
      const requests = (clients.get(ip) ?? 0) + 1
      clients.set(ip, requests)
      return requests <= 18
    },
    takeCall: () => count.run().changes === 1,
    close: () => db.close(),
  }
}
