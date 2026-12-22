import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openChannel } from '../server/chat/channel.mjs'
import { decide } from '../server/chat/route.mjs'
import faq from '../src/faq.json' with { type: 'json' }

const event = (text, thread = crypto.randomUUID()) => ({
  id: crypto.randomUUID(),
  thread,
  text,
  simulateFailure: false,
})

test('each published question retrieves exactly the published English answer', () => {
  for (const item of faq) {
    const r = decide(event(item.question), [])
    assert.equal(r.faq, item.id)
    assert.equal(r.reply, item.en)
  }
})
test('uncertain answers, timeouts and invalid model output go to sales', () => {
  const e = event('Are you open on Saturdays?')
  for (const predict of [
    () => {
      throw Error('timeout')
    },
    () => null,
    () => ({ id: 'hours', score: NaN }),
  ]) {
    assert.equal(decide(e, [], predict).reason, 'failure')
  }
  assert.equal(decide(event('Are you open and can you book me?'), [], () => null).reason, 'booking')
  assert.equal(decide(event('What is your cancellation policy?'), []).reason, 'unknown')
})
test('replay, conflict, ownership, context and later messages survive a restart', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'seri-chat-'))
  const file = join(dir, 'demo.db')
  let chat = openChannel(file)
  t.after(() => {
    chat.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const first = event('Are you open on Saturdays?')
  const { thread } = first
  assert.equal(chat.receive(first)[0], 201)
  const replay = chat.receive(first)[1]
  assert.equal(replay.duplicate, true)
  assert.equal(replay.events.length, 1)
  assert.equal(chat.receive({ ...first, text: 'tampered' })[0], 409)
  const follow = chat.receive(event('And Sunday?', thread))[1]
  assert.equal(follow.events.at(-1).match.contextual, true)
  const booking = event('Great, can you book me for this Saturday?', thread)
  const result = chat.receive(booking)[1]
  assert.equal(result.owner, 'sales')
  assert.match(result.events.at(-1).summary, /Studio hours/)
  assert.ok(result.events.at(-1).next)
  chat.close()
  chat = openChannel(file)
  assert.equal(chat.receive(booking)[1].duplicate, true)
  const more = chat.receive(event('What are your fees?', thread))[1]
  assert.equal(more.events.length, 4)
  assert.equal(more.events.filter((row) => row.kind === 'handoff').length, 1)
  assert.equal(more.events.at(-1).kind, 'paused')
  assert.equal(more.events.at(-1).reply, undefined)
  assert.equal(chat.receive(event('Sabtu buka tak?'))[1].events[0].language, 'ms')
})
test('synthetic service failure and invalid requests', (t) => {
  const chat = openChannel(':memory:')
  t.after(() => chat.close())
  const e = event('When are you open?')
  for (const bad of [
    null,
    {},
    { ...e, id: 'bad' },
    { ...e, thread: 123 },
    { ...e, text: ' ' },
    { ...e, text: 'x'.repeat(501) },
    { ...e, owner: 'sales' },
  ])
    assert.equal(chat.receive(bad)[0], 422)
  assert.equal(chat.receive({ ...e, simulateFailure: true })[1].events[0].reason, 'failure')
})
