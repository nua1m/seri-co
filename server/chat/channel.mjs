import { createHash } from 'node:crypto'
import { openDesk } from './desk.mjs'
import { DatabaseSync } from 'node:sqlite'
import { decide } from './route.mjs'
import { resolveMessage } from './language.mjs'
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
export function validEvent(data) {
  if (
    !data ||
    typeof data !== 'object' ||
    Array.isArray(data) ||
    typeof data.thread !== 'string' ||
    !uuid.test(data.thread)
  )
    return false
  if (data.read === true) return Object.keys(data).length === 2
  return (
    Object.keys(data).length === 4 &&
    typeof data.id === 'string' &&
    uuid.test(data.id) &&
    typeof data.text === 'string' &&
    data.text.trim().length > 0 &&
    data.text.length <= 500 &&
    !/[\u0000-\u0009\u000b-\u001f\u007f]/.test(data.text) &&
    typeof data.simulateFailure === 'boolean'
  )
}

// A row is a received message plus the single recorded outcome of handling it.
// In this simulated channel, saving a non-null reply IS delivery.
export function openChannel(file, transport) {
  const db = new DatabaseSync(file)
  db.exec(`
 PRAGMA busy_timeout=3000;
 CREATE TABLE IF NOT EXISTS ad_events(
 sequence INTEGER PRIMARY KEY, thread TEXT NOT NULL, event_id TEXT NOT NULL UNIQUE,
 inbound TEXT NOT NULL, simulate INTEGER NOT NULL, kind TEXT NOT NULL,
 outcome TEXT NOT NULL, received TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
 );
 CREATE TABLE IF NOT EXISTS retired_ids(fingerprint TEXT PRIMARY KEY, retired TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
 CREATE UNIQUE INDEX IF NOT EXISTS one_transfer ON ad_events(thread) WHERE kind='handoff';
 CREATE INDEX IF NOT EXISTS thread_order ON ad_events(thread,sequence);
 `)
  const rows = db.prepare(
    'SELECT event_id AS id,inbound AS text,simulate,outcome,received FROM ad_events WHERE thread=? ORDER BY sequence',
  )
  const seen = db.prepare('SELECT thread,inbound,simulate FROM ad_events WHERE event_id=?')
  const insert = db.prepare(
    'INSERT INTO ad_events(thread,event_id,inbound,simulate,kind,outcome) VALUES(?,?,?,?,?,?)',
  )
  function read(thread) {
    const events = rows.all(thread).map(({ outcome, ...data }) => ({ ...data, ...JSON.parse(outcome) }))
    return { owner: events.some((e) => e.kind === 'handoff') ? 'sales' : 'assistant', events }
  }
  // Retain a short-lived duplicate marker, without retaining text, after the demo chat expires.
  const fingerprint = (scope, id) =>
    createHash('sha256')
      .update(scope + ':' + id)
      .digest('hex')
  const remember = db.prepare('INSERT OR IGNORE INTO retired_ids(fingerprint) VALUES (?)')
  const retired = db.prepare('SELECT 1 FROM retired_ids WHERE fingerprint IN (?,?) LIMIT 1')
  function expired(data) {
    return retired.get(
      fingerprint('thread', data.thread),
      data.read ? null : fingerprint('event', data.id),
    )
  }
  function handle(data, prepared) {
    if (!validEvent(data)) return [422, {}]
    if (expired(data)) return [410, {}]
    if (data.read) return [200, read(data.thread)]
    const { id, thread, text, simulateFailure } = data
    const existing = seen.get(id)
    if (existing) {
      if (
        existing.thread !== thread ||
        existing.inbound !== text ||
        existing.simulate !== Number(simulateFailure)
      )
        return [409, {}]
      return [200, { ...read(thread), duplicate: true }]
    }
    const history = read(thread)
    if (history.events.filter((e) => e.text).length >= 100 || history.events.length >= 200)
      return [413, {}]
    const outcome =
      history.owner === 'sales' ? { kind: 'paused' } : (prepared ?? decide(data, history.events))
    insert.run(thread, id, text, Number(simulateFailure), outcome.kind, JSON.stringify(outcome))
    return [201, { ...read(thread), duplicate: false }]
  }
  function receive(data, prepared) {
    // Serialise ownership changes and retries, even across database connections.
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = handle(data, prepared)
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
  // Keep requests for a thread in order. No network call holds a database lock.
  const queue = new Map()
  async function processMessage(data, provider) {
    if (expired(data)) return [410, {}]
    if (seen.get(data.id)) return receive(data)
    const history = read(data.thread)
    if (
      history.owner === 'sales' ||
      history.events.filter((e) => e.text).length >= 100 ||
      history.events.length >= 200
    )
      return receive(data)
    const outcome = await resolveMessage(data, history.events, provider, transport)
    return receive(data, outcome)
  }
  return {
    receive,
    sales: openDesk(db, read, uuid),
    async deliver(data, provider) {
      if (!validEvent(data)) return [422, {}]
      if (data.read) return handle(data)
      const previous = queue.get(data.thread) ?? Promise.resolve()
      const next = previous.catch(() => {}).then(() => processMessage(data, provider))
      queue.set(data.thread, next)
      try {
        return await next
      } finally {
        if (queue.get(data.thread) === next) queue.delete(data.thread)
      }
    },
    expire() {
      db.exec('BEGIN IMMEDIATE')
      try {
        db.exec("DELETE FROM retired_ids WHERE retired<datetime('now','-7 days')")
        const old = db
          .prepare(
            "DELETE FROM ad_events WHERE thread IN (SELECT thread FROM ad_events GROUP BY thread HAVING MAX(received)<datetime('now','-1 day')) RETURNING thread,event_id",
          )
          .all()
        for (const row of old) {
          remember.run(fingerprint('event', row.event_id))
          remember.run(fingerprint('thread', row.thread))
        }
        db.exec('COMMIT')
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    },
    close: () => db.close(),
  }
}
