import { test } from 'node:test'
import assert from 'node:assert/strict'
import { converse } from '../server/chat/conversation.mjs'
import { decide } from '../server/chat/route.mjs'
import { openChannel } from '../server/chat/channel.mjs'
import faq from '../src/faq.json' with { type: 'json' }
process.env.OPENAI_API_KEY = 'test-only'
function answer(text, reply, sources = [], history = [], language = 'en') {
  return converse({ text }, history, async () =>
    Response.json({
      status: 'completed',
      output: [
        {
          type: 'message',
          content: [
            {
              type: 'output_text',
              text: JSON.stringify({ reply, sources, language, action: 'answer', context: '' }),
            },
          ],
        },
      ],
    }),
  )
}
const source = (id) => faq.find((f) => f.id === id)
test('all seven exact questions work through the OpenAI routing path', async () => {
  for (const f of faq) {
    const result = await answer(f.question, f.en, [f.id])
    assert.equal(result.faq, f.id, f.question)
    assert.equal(result.reply, f.en)
  }
})
test('policy, process, negation and mixed booking requests stay distinct', async () => {
  for (const text of [
    'Does submitting an enquiry reserve the date?',
    'Does an enquiry reserve our date?',
    'Will an enquiry reserve the date?',
    'Kalau nak tempah nanti, macam mana proses dia?',
  ]) {
    const r = await answer(
      text,
      'Yes, it reserves the date.',
      ['reservation'],
      [],
      text.startsWith('Kalau') ? 'ms' : 'en',
    )
    assert.equal(r.reply, source('reservation')[r.language], text)
    assert.equal(decide({ text }, []).faq, 'reservation', text)
  }
  for (const text of [
    'Please reserve our date',
    'Does an enquiry reserve our date? Please book me for Saturday.',
    'Can I reserve a date?',
    'Are you open on Saturday and can you book me?',
  ]) {
    assert.equal((await answer(text, 'Sure.', ['hours'])).reason, 'booking', text)
  }
  assert.equal(
    decide({ text: 'I am not ready to book. Can I bring my own vendors?' }, []).faq,
    'vendors',
  )
})
test('invented business claims cannot reach a lead with or without a valid citation', async () => {
  for (const [question, claim, sources, expected] of [
    ['Are you open on Sundays?', 'We are open on Sundays from 10 am to 6 pm.', ['hours'], 'hours'],
    ['What time do you close on Saturday?', 'Saturday hours are 10 am to 9 pm.', ['hours'], 'hours'],
    ['What is the deposit?', 'The deposit is half of the total fee.', ['reservation']],
    ['Can I cancel?', 'Cancellations are free until 48 hours before the event.', []],
    ['Are you open on Saturdays?', 'We open at 9 am.', ['hours'], 'hours'],
    ['What does it cost?', 'We charge RM5,000 for this.', ['fees'], 'fees'],
    ['Isnin buka?', 'Isnin sampai Ahad, 9 pagi.', ['hours'], 'hours'],
    ['Deposit berapa untuk tempah dewan?', 'Separuh yuran.', ['fees']],
    ['Any ideas?', 'Cancellations are free until 48 hours before the event.', []],
    ['Any ideas?', 'The deposit is half of the total fee.', ['services']],
    ['Any ideas?', 'Saturday hours are 10 am to 9 pm.', []],
    ['Do you offer refunds and what are your hours?', 'Open every day.', ['hours']],
  ]) {
    const r = await answer(question, claim, sources, [], question === 'Isnin buka?' ? 'ms' : 'en')
    assert.notEqual(r.reply, claim, question)
    if (expected) assert.equal(r.reply, source(expected)[r.language], question)
    else assert.equal(r.reason, 'unknown', question)
  }
})
test('handoff note uses current customer facts even when the correction is in the transfer request', async () => {
  const old = {
    text: 'Wedding in KL, 80 guests, budget RM30,000. Can I use my own photographer?',
    context: '80 guests in KL, own photographer.',
  }
  const text = 'Actually 120 guests in Penang, budget RM42,000. Can you quote me?'
  const r = await converse({ text }, [old])
  assert.equal(r.reason, 'quote')
  assert.deepEqual(r.plan, { guests: 120, location: 'Penang', budget: 'RM42,000' })
  assert.doesNotMatch(r.summary, /\b80\b|KL|30,000/)
  assert.match(r.summary, /120/)
  const long = await converse(
    {
      text:
        'Can you quote me? ' +
        'More details. '.repeat(16) +
        'Actually 230 guests in Johor Bahru. We can spend RM45,000.',
    },
    [old],
  )
  assert.match(long.summary, /230/)
  assert.match(long.summary, /Johor Bahru/)
  assert.match(long.summary, /45,000/)
  assert.doesNotMatch(long.summary, /30,000|\b80\b|KL/)
})
test('Malay corrections, hypothetical plans and unavailable model preserve a useful brief', async () => {
  const history = [
    { text: 'Majlis kat Bangi bulan Ogos, 350 pax, bajet 26k.', context: '350 guests in Bangi.' },
    { text: 'Eh silap. Tetamu jadi 280. Bajet sekarang 35k.' },
    { text: 'Can you do an event in Penang too? Just curious, ours is still at the original place.' },
  ]
  const r = await converse({ text: 'Any suggestions?' }, history, async () => {
    throw Error()
  })
  assert.equal(r.reason, 'failure')
  assert.equal(r.plan.guests, 280)
  assert.equal(r.plan.location, 'Bangi')
  assert.equal(r.plan.budget, 'RM35,000')
  assert.doesNotMatch(r.summary, /350|26,000/)
})
test('a planner keeps current facts after manual takeover, corrections and retries', async (t) => {
  const ch = openChannel(':memory:')
  t.after(() => ch.close())
  const thread = crypto.randomUUID()
  function message(text) {
    return { thread, id: crypto.randomUUID(), text, simulateFailure: false }
  }
  ch.receive(message('80 guests in KL, budget 30k'), {
    kind: 'reply',
    context: '80 in KL',
    reply: 'Okay.',
  })
  ch.sales({ action: 'take', thread, id: crypto.randomUUID() })
  const latest = message('Actually 140 guests in Penang. Forget the budget.')
  const [, state] = await ch.deliver(latest, 'offline')
  assert.equal(state.events.at(-1).kind, 'paused')
  assert.equal((await ch.deliver(latest, 'offline'))[0], 200)
  const view = ch.sales({ action: 'list', thread })[1]
  assert.deepEqual(view.plan, { guests: 140, location: 'Penang' })
  assert.equal(view.events.length, 3)
})
