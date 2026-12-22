import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { startTestServer } from '../tests/start-server.mjs'

// Exercise the packaged OpenAI adapter without a real key, network request or persistent data.
async function modelSmoke(directory) {
  const { openChannel } = await import(pathToFileURL(join(directory, 'server/chat/channel.mjs')).href)
  const previous = process.env.OPENAI_API_KEY
  process.env.OPENAI_API_KEY = 'mock-smoke-only'
  let calls = 0
  const db = openChannel(':memory:', async () => {
    calls++
    if (calls > 1) throw Error('Synthetic provider outage')
    const proposal = {
      action: 'answer',
      language: 'en',
      sources: ['hours'],
      context: '',
      reply: 'Saturday hours are 10 am to 9 pm.',
    }
    return Response.json({
      status: 'completed',
      output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(proposal) }] }],
    })
  })
  const send = (text, thread = crypto.randomUUID()) =>
    db.deliver({ text, thread, id: crypto.randomUUID(), simulateFailure: false }, 'openai')
  try {
    const [, routine] = await send('Are you open on Saturdays?')
    assert.match(routine.events[0].reply, /10 am to 6 pm/)
    assert.doesNotMatch(routine.events[0].reply, /9 pm/)
    const [, policy] = await send('Does an enquiry reserve our date?')
    assert.equal(policy.events[0].faq, 'reservation')
    const thread = crypto.randomUUID()
    const [, failure] = await send('What services do you offer?', thread)
    assert.equal(failure.events[0].reason, 'failure')
    const [, follow] = await send('Hi?', thread)
    assert.equal(follow.events[1].kind, 'paused')
    assert.equal(calls, 2)
    console.log(
      'PASS  Packaged OpenAI route with simulated provider: corrected false hours, answered policy, transferred on outage and stayed paused',
    )
  } finally {
    db.close()
    if (previous === undefined) delete process.env.OPENAI_API_KEY
    else process.env.OPENAI_API_KEY = previous
  }
}
export async function smoke(directory) {
  await modelSmoke(directory)
  const port = 4193
  const root = 'http://127.0.0.1:' + port
  const stop = await startTestServer(port, directory)
  const thread = crypto.randomUUID()
  const event = (text) => ({ thread, id: crypto.randomUUID(), text, simulateFailure: false })
  async function post(data, expected = 201) {
    const response = await fetch(root + '/api/chat', {
      method: 'POST',
      headers: { origin: root, 'content-type': 'application/json' },
      body: JSON.stringify(data),
      signal: AbortSignal.timeout(5000),
    })
    assert.equal(response.status, expected)
    return response.json()
  }
  try {
    const page = await fetch(root)
    assert.equal(page.status, 200)
    const html = await page.text()
    assert.match(html, /ask-seri/)
    const script = html.match(/src="(\/assets\/index-[^"]+\.js)"/)[1]
    assert.equal((await fetch(root + script)).status, 200)
    console.log('PASS  Web page and compiled browser app served from packaged release')
    const desk = await fetch(root + '/sales')
    assert.equal(desk.status, 200)
    const staffScript = (await desk.text()).match(/src="(\/assets\/sales-[^"]+\.js)"/)[1]
    assert.equal((await fetch(root + staffScript)).status, 200)
    const inbox = await fetch(root + '/api/sales', {
      method: 'POST',
      headers: { origin: root, 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'list' }),
    })
    assert.equal(inbox.status, 401)
    console.log('PASS  Sales studio served and anonymous inbox access denied')
    const hours = event('Are you open on Saturdays?')
    const reply = await post(hours)
    assert.equal(reply.events[0].faq, 'hours')
    assert.match(reply.events[0].reply, /10 am to 6 pm/)
    console.log('PASS  Routine answer —', reply.events[0].reply)
    const booking = event('Great, can you book me for this Saturday?')
    const sales = await post(booking)
    assert.equal(sales.owner, 'sales')
    assert.equal(sales.events[1].reason, 'booking')
    assert.match(sales.events[1].summary, /Studio hours/)
    console.log('PASS  Handoff —', sales.events[1].summary, sales.events[1].next)
    for (const original of [hours, booking]) {
      const retry = await post(original, 200)
      assert.equal(retry.duplicate, true)
      assert.deepEqual(retry.events, sales.events)
    }
    console.log(
      'PASS  Replayed both event IDs — still 2 messages, 2 outgoing including acknowledgement, 1 handoff',
    )
    const paused = await post(event('What time do you open?'))
    assert.equal(paused.events[2].kind, 'paused')
    assert.equal(paused.events[2].reply, undefined)
    console.log('PASS  Sales owns the chat — third message recorded without a bot reply')
    const failure = await post({
      ...hours,
      thread: crypto.randomUUID(),
      id: crypto.randomUUID(),
      simulateFailure: true,
    })
    assert.equal(failure.owner, 'sales')
    assert.equal(failure.events[0].reason, 'failure')
    console.log('PASS  Simulated AI failure —', failure.events[0].label)
  } finally {
    stop()
  }
}
