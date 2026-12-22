import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'

const { events, collections } = JSON.parse(
  readFileSync(new URL('../src/studio.json', import.meta.url), 'utf8'),
)
const fields = ['id', 'event', 'city', 'guests', 'date', 'inspiration', 'name', 'email', 'notes']
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const localDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kuala_Lumpur' })

export function validate(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).length !== fields.length)
    return null
  if (
    fields.some(
      (field) => typeof raw[field] !== 'string' || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(raw[field]),
    )
  )
    return null
  const data = Object.fromEntries(fields.map((field) => [field, raw[field].trim()]))
  if (!uuid.test(data.id) || !events.includes(data.event)) return null
  if (
    !data.city ||
    data.city.length > 70 ||
    !data.name ||
    data.name.length > 80 ||
    data.notes.length > 700
  )
    return null
  if (data.email.length > 180 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) return null
  if (!/^[1-9]\d{0,4}$/.test(data.guests) || Number(data.guests) > 10000) return null
  if (data.inspiration && !collections.some((item) => item.id === data.inspiration)) return null
  if (data.date) {
    const date = new Date(data.date + 'T00:00:00Z')
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(data.date) ||
      Number.isNaN(date.valueOf()) ||
      date.toISOString().slice(0, 10) !== data.date ||
      data.date < localDay.format(new Date())
    )
      return null
  }
  return data
}

export function openStore(file) {
  const db = new DatabaseSync(file)
  db.exec(
    'CREATE TABLE IF NOT EXISTS enquiries(id TEXT PRIMARY KEY, data TEXT NOT NULL, created TEXT DEFAULT CURRENT_TIMESTAMP)',
  )
  const insert = db.prepare('INSERT INTO enquiries(id,data) VALUES(?,?) ON CONFLICT(id) DO NOTHING')
  const get = db.prepare('SELECT data FROM enquiries WHERE id=?')
  return {
    save(data) {
      const entry = JSON.stringify(data)
      if (insert.run(data.id, entry).changes) return 201
      return get.get(data.id)?.data === entry ? 200 : 409
    },
    expire() {
      db.exec("DELETE FROM enquiries WHERE created < datetime('now','-1 day')")
    },
    close() {
      db.close()
    },
  }
}
