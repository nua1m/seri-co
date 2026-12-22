// A live, synthetic check. This only prints its own conversation and never needs a key.
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'

const local = process.argv.includes('--local')
const provider = local ? 'ollama' : 'openai'
const origin = 'http://127.0.0.1:' + (local ? '4178' : '4179')
const thread = crypto.randomUUID()
const db = new DatabaseSync(new URL('../.data/chat.sqlite3', import.meta.url), { readOnly: true })
const statement = db.prepare('SELECT outcome FROM ad_events WHERE thread=? AND event_id=?')
async function send(text, id = crypto.randomUUID(), status = 201) {
  const res = await fetch(origin + '/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', origin },
    body: JSON.stringify({ thread, id, text }),
    signal: AbortSignal.timeout(48000),
  })
  assert.equal(res.status, status)
  const chat = await res.json()
  const last = chat.events.at(-1)
  assert.equal(last.id, id)
  assert.ok(!('summary' in last || 'provider' in last))
  const row = JSON.parse(statement.get(thread, id).outcome)
  console.log(
    text,
    '=>',
    row.provider ?? 'studio',
    row.kind,
    row.topic ?? row.reason ?? '',
    row.reply ?? '',
  )
  return { row, chat, id }
}
try {
  const intro = await send('Im planning to get married next year')
  assert.equal(intro.row.kind, 'reply')
  if (!local) assert.equal(intro.row.provider, 'openai')
  const ideas = await send('idk, im still thinking, what do you suggest?')
  assert.notEqual(ideas.row.reply, intro.row.reply)
  if (local) assert.match(ideas.row.reply, /Janda Baik.*Langkawi/)
  else assert.equal(ideas.row.provider, 'openai')
  assert.equal(ideas.chat.owner, 'assistant')
  if (local) {
    assert.equal((await send('I prefer the garden')).row.topic, 'Garden wedding')
    assert.equal((await send('Yes please')).row.faq, 'timing')
  } else {
    const guests = await send(
      'I prefer a garden in KL, 80 guests. We have a budget of RM 30000 but are not ready to book.',
    )
    assert.equal(guests.row.kind, 'reply')
    const memory = await send('How many guests did I say, and how early should we start planning?')
    assert.equal(memory.row.kind, 'reply')
    assert.match(memory.row.reply, /\b80\b|eighty/i)
    assert.ok(memory.row.sources.includes('timing'))
  }
  const model = await send('When do you guys shut for the day?')
  assert.equal(model.row.provider, provider)
  assert.ok(local ? model.row.faq === 'hours' : model.row.sources.includes('hours'))
  const text = 'Can you book me for Saturday?'
  const booking = await send(text)
  assert.equal(booking.row.reason, 'booking')
  assert.equal(booking.chat.owner, 'sales')
  const replay = await send(text, booking.id, 200)
  assert.deepEqual(replay.chat.events, booking.chat.events)
  const paused = await send('How much does it cost?')
  assert.equal(paused.row.kind, 'paused')
  assert.equal(paused.row.reply, undefined)
  console.log('PASS', provider, 'verified from stored outcome. No extra handoff or reply.')
} finally {
  db.close()
}
