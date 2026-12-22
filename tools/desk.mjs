import { DatabaseSync } from 'node:sqlite'
import { existsSync } from 'node:fs'

const dbPath = new URL('../.data/chat.sqlite3', import.meta.url)
if (!existsSync(dbPath)) {
  console.log('No conversations yet.')
  process.exit(0)
}
const db = new DatabaseSync(dbPath, { readOnly: true })
const rows = db
  .prepare('SELECT thread FROM ad_events GROUP BY thread ORDER BY MAX(sequence) DESC LIMIT 5')
  .all()
const events = db.prepare(
  'SELECT received, inbound, outcome FROM ad_events WHERE thread=? ORDER BY sequence',
)
if (!rows.length) console.log('No conversations yet.')
for (const row of rows) {
  const messages = events.all(row.thread).map((e) => ({ ...e, ...JSON.parse(e.outcome) }))
  const transfer = messages.find((m) => m.kind === 'handoff')
  console.log('\n---', row.thread.slice(0, 8), transfer ? 'PLANNER' : 'ASSISTANT', '---')
  if (transfer) console.log(transfer.label, '\n', transfer.summary, '\n', transfer.next)
  for (const message of messages) {
    if (message.inbound) console.log(message.received + ' UTC  Customer >', message.inbound)
    if (message.reply)
      console.log(
        message.sender === 'planner' ? 'Planner >' : message.sender === 'system' ? 'Status >' : 'Seri >',
        message.reply,
      )
  }
  console.log(
    messages.filter((m) => m.inbound).length,
    'received,',
    messages.filter((m) => m.reply).length,
    'sent,',
    Number(!!transfer),
    'handoff(s)',
  )
}
db.close()
