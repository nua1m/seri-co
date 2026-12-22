import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openChannel } from '../server/chat/channel.mjs'

const input = (thread, text) => ({ thread, id: crypto.randomUUID(), text, simulateFailure: false })
test('a planner taking over during inference wins even if the model completes successfully', async (t) => {
  const started = Promise.withResolvers()
  const finish = Promise.withResolvers()
  const chat = openChannel(':memory:', async () => {
    started.resolve()
    return finish.promise
  })
  t.after(() => chat.close())
  const thread = crypto.randomUUID()
  chat.receive(input(thread, 'Hi'))
  const pending = chat.deliver(input(thread, 'I am thinking about flowers'), 'ollama')
  await started.promise
  const take = { thread, id: crypto.randomUUID(), action: 'take' }
  assert.equal(chat.sales(take)[0], 201)
  assert.equal(chat.sales({ ...take, id: crypto.randomUUID() })[0], 200)
  finish.resolve({ intent: 'services' })
  const [, state] = await pending
  assert.equal(state.owner, 'sales')
  assert.equal(state.events.filter((e) => e.kind === 'handoff').length, 1)
  assert.equal(state.events.at(-1).kind, 'paused')
  assert.equal(state.events.at(-1).reply, undefined)
})
test('staff operations require a real conversation, ownership, valid content and consistent replay IDs', (t) => {
  const chat = openChannel(':memory:')
  t.after(() => chat.close())
  const thread = crypto.randomUUID()
  const reply = { action: 'reply', thread, id: crypto.randomUUID(), text: 'Yes, I can help.' }
  assert.equal(chat.sales(reply)[0], 404)
  chat.receive(input(thread, 'Hi'))
  assert.equal(chat.sales(reply)[0], 409)
  chat.receive(input(thread, 'Can I speak to someone?'))
  const [, view] = chat.sales({ action: 'list' })
  assert.equal(view.items[0].label, 'Requested a person')
  assert.deepEqual(chat.sales({ action: 'list', version: view.version })[1], { unchanged: true })
  assert.equal(chat.sales({ ...reply, text: ' ' })[0], 422)
  assert.equal(chat.sales({ ...reply, text: 'a'.repeat(1001) })[0], 422)
  assert.equal(chat.sales(reply)[0], 201)
  assert.equal(chat.sales(reply)[0], 200)
  assert.equal(chat.sales({ ...reply, text: 'Changed' })[0], 409)
  const [, next] = chat.sales({ action: 'list', thread, version: view.version })
  assert.equal(next.events.length, 3)
  assert.equal(next.events.at(-1).reply, reply.text)
  assert.equal(next.items[0].kind, 'planner')
  assert.equal(chat.receive(input(thread, 'Are you open today?'))[1].events.at(-1).kind, 'paused')
})
