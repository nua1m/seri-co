import { test } from 'node:test'
import assert from 'node:assert/strict'
import faq from '../src/faq.json' with {type:'json'}
import { inferLocal, resolveMessage } from '../server/chat/language.mjs'

test('a returning couple gets ideas even if a model keeps suggesting the introductory intent', async () => {
  const history = []
  async function ask(text) {
    const result = await resolveMessage({ text }, history, 'ollama', async () => ({
      intent: 'wedding_intro',
    }))
    history.push(result)
    return result
  }
  const intro = await ask('Im planning to get married next year')
  assert.equal(intro.topic, 'Wedding plans')
  const ideas = await ask('idk, im still thinking, what do you suggest?')
  assert.match(ideas.reply, /garden.*Langkawi/)
  assert.notEqual(ideas.reply, intro.reply)
  assert.equal((await ask('Beach please')).topic, 'Beach wedding')
  assert.equal((await ask('yes')).faq, 'timing')
  assert.equal((await ask('can i book this Saturday')).reason, 'booking')
  const previous = [intro]
  const guarded = await resolveMessage(
    { text: 'Where could we begin?' },
    previous,
    'ollama',
    async () => ({ intent: 'wedding_intro' }),
  )
  assert.equal(guarded.topic, 'Wedding settings')
  assert.equal(
    (await resolveMessage({ text: 'Can I get a discount?' }, previous, 'offline')).reason,
    'quote',
  )
})

test('exploring a wedding is different from requesting a date', async () => {
  const ask = (text, history = []) =>
    resolveMessage({ text }, history, 'ollama', async () => ({ intent: 'booking' }))
  const intro = await ask('hi, im planning to get married net year, can u help me')
  assert.equal(intro.kind, 'reply')
  assert.match(intro.reply, /venue in mind/)
  assert.equal((await ask('not yet', [intro])).faq, 'timing')
  assert.equal((await ask('Can I book a date?', [intro])).reason, 'booking')
  assert.equal((await ask('Saya nak kahwin tahun depan, boleh bantu?')).language, 'ms')
})

test('language model only selects a topic, not the delivered wording', async () => {
  const query = { text: 'When do you guys shut for the day?' }
  const hours = await resolveMessage(query, [], 'ollama', async () => ({ intent: 'hours' }))
  assert.equal(hours.provider, 'ollama')
  assert.equal(hours.reply, faq.find((f) => f.id === 'hours').en)
  const error = await resolveMessage(query, [], 'ollama', async () => {
    throw Error('timeout')
  })
  assert.equal(error.reason, 'failure')
  let calls = 0
  const postcode = await resolveMessage(
    { text: 'Do you cover postcode 50450?' },
    [],
    'ollama',
    async () => {
      calls++
    },
  )
  assert.equal(calls, 0)
  assert.equal(postcode.reason, 'unknown')
})

test('local model cannot smuggle generated copy through a classification', async () => {
  await assert.rejects(() =>
    inferLocal('Fees?', null, async () =>
      Response.json({ done: true, message: { content: '{"intent":"fees","reply":"invented"}' } }),
    ),
  )
})
