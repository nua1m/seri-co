import test from 'node:test'
import assert from 'node:assert/strict'
import { customerBudget, plannerCopy, recallBudget } from '../server/chat/planner.mjs'
import { converse } from '../server/chat/conversation.mjs'

process.env.OPENAI_API_KEY = 'tests-only'
function mock(reply, inspect = () => {}) {
  return async (_, options) => {
    inspect(JSON.parse(JSON.parse(options.body).input))
    return Response.json({
      status: 'completed',
      output: [
        {
          type: 'message',
          content: [
            {
              type: 'output_text',
              text: JSON.stringify({
                action: 'answer',
                language: 'ms',
                sources: [],
                context: 'Wedding in Shah Alam for 450 guests.',
                reply,
              }),
            },
          ],
        },
      ],
    })
  }
}

test('customer budget follows corrections across the history window and never uses a bot estimate', () => {
  const history = [
    { text: 'My budget is 30k, 1000 pax' },
    { text: 'Bajet kami sekarang RM32,000.' },
    ...Array.from({ length: 11 }, () => ({ text: 'Okay', reply: 'Budget 2k' })),
  ]
  assert.equal(customerBudget('Bajet berapa tadi?', history), 'RM32,000')
  assert.equal(customerBudget('budget of 25.5k', history), 'RM25,500')
  assert.equal(customerBudget('abaikan bajet tadi', history), undefined)
  assert.equal(customerBudget('budget 30k to 50k', history), undefined)
  assert.equal(customerBudget('bajet 1000 pax', []), undefined)
  assert.equal(customerBudget('What was my budget?', []), undefined)
  assert.equal(recallBudget('Saya nak tema yang ringkas.', history), undefined)
  assert.equal(recallBudget('Bajet 24k, berapa meja yang sesuai?', history), undefined)
  assert.equal(recallBudget('Boleh ringkaskan rancangan tadi?', history), 'RM32,000')
})

test('recall and sales notes include the verified amount without authorising a studio quote', async () => {
  const history = [
    { text: 'budget 32k. 600 pax', reply: 'Okay' },
    { text: '450 pax je', context: '450 guests' },
  ]
  const r = await converse(
    { text: 'Bajet saya berapa?' },
    history,
    mock('Jumlah tetamu 450 orang.', (input) => assert.equal(input.serverAddsBudget, true)),
  )
  assert.equal(r.reply, 'Jumlah tetamu 450 orang. Bajet awak RM32,000.')
  const booking = await converse({ text: 'Please book me for Saturday' }, history)
  assert.match(booking.summary, /RM32,000.*450 guests/)
  for (const answer of ['Our fee is [BUDGET].', 'Bajet awak RM45,000.', 'Our fee is RM32,000.']) {
    assert.equal((await converse({ text: 'Budget?' }, history, mock(answer))).kind, 'handoff')
  }
})

test('process and hypothetical questions reach GPT while direct requests still transfer', async () => {
  for (const text of [
    'Do I have to talk to a planner before I can get ideas?',
    'Kalau nak tempah, macam mana proses dia?',
    'Macam mana proses kalau nak tempah?',
    'Should I talk to a planner?',
  ]) {
    const r = await converse({ text }, [], mock('Boleh mula dengan idea dulu.'))
    assert.equal(r.kind, 'reply', text)
  }
  assert.equal((await converse({ text: 'Nak tempah tarikh ini' }, [])).reason, 'booking')
  assert.equal((await converse({ text: 'Can I talk to a planner?' }, [])).reason, 'human')
})
test('punctuation is cleaned on delivery in either language', async () => {
  assert.equal(plannerCopy('9–12 bulan', undefined, 'ms'), '9 hingga 12 bulan')
  assert.equal(plannerCopy('9—12 months', undefined, 'en'), '9 to 12 months')
  const r = await converse(
    { text: 'Any ideas?' },
    [],
    mock('Cuba satu meja dulu — tengok kalau cukup terang.'),
  )
  assert.equal(r.reply, 'Cuba satu meja dulu, tengok kalau cukup terang.')
})
test('budget-only recall works without generated amounts and a new customer never inherits a budget', async () => {
  const history = [{ text: 'My budget is RM35000' }]
  const r = await converse({ text: 'Bajet berapa tadi?' }, history, mock(''))
  assert.equal(r.reply, 'Bajet awak RM35,000.')
  const first = await converse({ text: 'What was my budget?' }, [], mock('Belum diberitahu.'))
  assert.doesNotMatch(first.reply, /35,000/)
})
test('a Malay recap keeps the corrected headcount and states the budget only once', async () => {
  const r = await converse(
    { text: 'Ingat tak berapa orang dan bajet tadi?' },
    [
      { text: 'Bajet 26k, 350 tetamu', reply: 'Bajet awak RM26,000.' },
      { text: 'Sebenarnya 280 orang.', context: '280 guests. Budget RM26,000.' },
    ],
    mock('280 orang.', (input) => {
      assert.doesNotMatch(JSON.stringify(input), /26k|26,000/)
      assert.match(input.history[1].customer, /280/)
    }),
  )
  assert.equal(r.reply, '280 orang. Bajet awak RM26,000.')
})
