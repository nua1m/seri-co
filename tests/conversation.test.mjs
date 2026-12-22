import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveMessage } from '../server/chat/language.mjs'
import { openChannel } from '../server/chat/channel.mjs'
import faq from '../src/faq.json' with { type: 'json' }

process.env.OPENAI_API_KEY = 'unit-test-only'
const sample = {
  action: 'answer',
  language: 'en',
  sources: [],
  reply: 'How about a relaxed garden dinner with a covered backup space?',
  context: 'Planning a small wedding next year.',
}
const response = (values = {}) =>
  Response.json({
    status: 'completed',
    output: [
      {
        type: 'message',
        content: [{ type: 'output_text', text: JSON.stringify({ ...sample, ...values }) }],
      },
    ],
  })
const ask = (text, history = [], provider = async () => response()) =>
  resolveMessage({ text }, history, 'openai', provider)

test('GPT selects the hours source and the server sends the approved hours', async () => {
  let request
  const copy = 'Yes, we open at 10 am on Saturdays and close at 6 pm, Malaysia time.'
  const answer = await ask('Are you open on Saturdays?', [], async (url, options) => {
    request = { url, ...JSON.parse(options.body) }
    return response({ sources: ['hours'], reply: copy })
  })
  assert.equal(request.url, 'https://api.openai.com/v1/responses')
  assert.equal(request.store, false)
  assert.equal(request.text.format.strict, true)
  for (const item of faq) assert.ok(request.instructions.includes(item.en))
  assert.equal(answer.faq, 'hours')
  assert.equal(answer.reply, faq.find((f) => f.id === 'hours').en)
  assert.notEqual(answer.reply, copy)
  assert.equal(answer.kind, 'reply')
})
test('short replies and corrections use only recent customer-visible messages and preferences', async () => {
  const history = Array.from({ length: 12 }, (_, i) => ({
    text: 'turn ' + i,
    reply: 'response ' + i,
    summary: 'internal',
    id: 'secret',
  }))
  history.at(-1).context = 'Garden, 80 guests'
  history.at(-1).text = 'Contact demo@example.com or 0123456789'
  let input
  const result = await ask('Actually 100 guests', history, async (url, options) => {
    input = JSON.parse(JSON.parse(options.body).input)
    return response({ context: 'Garden, 100 guests' })
  })
  assert.equal(input.history.length, 10)
  assert.equal(input.history[0].customer, 'turn 2')
  assert.equal(input.history.at(-1).seri, 'response 11')
  assert.equal(input.preferences, 'Garden, 80 guests')
  assert.doesNotMatch(JSON.stringify(input), /internal|secret|demo@example|0123456789/)
  assert.equal(result.context, 'Garden, 100 guests')
})
test('budget, exploratory dates and general planning requests can stay with Seri', async () => {
  for (const text of [
    'I am not ready to book yet',
    'Budget RM20k and 80 guests',
    'How early should I book?',
    'Ada 100 orang, nak garden wedding',
    'Do you have a booking policy?',
    'Maybe next Saturday',
    'Can I get some ideas?',
    'What is your usual planning fee?',
  ]) {
    assert.equal((await ask(text)).kind, 'reply', text)
  }
})
test('mandatory transfers beat a model that wants to answer', async () => {
  for (const [text, reason] of [
    ['Great, can you book me for this Saturday?', 'booking'],
    ['Can I talk to a person?', 'human'],
    ['Can you give me a discount for a group of 20?', 'quote'],
    ['Can I get a custom quote?', 'quote'],
    ['Does your service cover my postcode?', 'unknown'],
    ['Saya nak tempah tarikh ini', 'booking'],
  ]) {
    const r = await ask(text, [{ context: 'Garden wedding for 50 people.' }])
    assert.equal(r.reason, reason, text)
    assert.match(r.summary, /Garden wedding/)
    assert.ok(r.next)
    assert.ok(r.reply.length < 80)
  }
})
test('model can ask one clarification and flag an indirect request for a planner', async () => {
  const first = await ask('what about that?', [], async () =>
    response({ action: 'clarify', reply: 'Do you mean the ceremony or dinner?' }),
  )
  assert.equal(first.clarified, true)
  assert.equal(
    (await ask('huh', [first], async () => response({ action: 'clarify' }))).reason,
    'unknown',
  )
  const result = await ask('Put me through to someone', [first], async () =>
    response({ action: 'human', reply: 'unsent text' }),
  )
  assert.equal(result.reason, 'human')
  assert.doesNotMatch(result.reply, /unsent/)
})
test('unsafe claims, unknown sources, repeated answers and failed API calls fail closed', async () => {
  for (const reply of [
    'Your booking is confirmed.',
    'That will be RM 999.',
    'We charge a flat fee.',
    'See https://example.org',
    '',
  ]) {
    assert.equal((await ask('Question', [], async () => response({ reply }))).kind, 'handoff', reply)
  }
  assert.equal((await ask('Question', [sample])).reason, 'unknown')
  for (const provider of [
    async () => response({ sources: ['made-up'] }),
    async () => Response.json({ status: 'incomplete' }),
    async () => {
      throw Error('outage')
    },
  ])
    assert.equal((await ask('Question', [], provider)).reason, 'failure')
})
test('live path deduplicates races and stops calling GPT once sales takes over', async (t) => {
  const channel = openChannel(':memory:')
  const previous = globalThis.fetch
  t.after(() => {
    globalThis.fetch = previous
    channel.close()
  })
  let calls = 0
  globalThis.fetch = async () => {
    calls++
    return response()
  }
  const lead = {
    thread: crypto.randomUUID(),
    id: crypto.randomUUID(),
    text: 'We want wedding ideas',
    simulateFailure: false,
  }
  const send = (e) => channel.deliver(e, 'openai')
  const results = await Promise.all([
    send(lead),
    send(lead),
    send({ ...lead, id: crypto.randomUUID(), text: 'Book me for Saturday' }),
    send({ ...lead, id: crypto.randomUUID(), text: 'Hello?' }),
  ])
  assert.equal(calls, 1)
  assert.equal(results[1][1].duplicate, true)
  const final = results.at(-1)[1]
  assert.deepEqual(
    final.events.map((e) => e.kind),
    ['reply', 'handoff', 'paused'],
  )
  assert.equal(final.events.at(-1).reply, undefined)
  assert.equal(final.owner, 'sales')
})
