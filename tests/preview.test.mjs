import test from 'node:test'
import assert from 'node:assert/strict'
import { gptHome, gptReady } from '../server/preview.mjs'
import { resolveMessage } from '../server/chat/language.mjs'

const connected = () => ({ stage: 'connected', model: 'test-model' })
const html = (body) => new Response(body, { headers: { 'content-type': 'text/html' } })

test('the launcher checks the live Seri page without sending conversation data', async () => {
  const ready = await gptReady(connected, async (url, options) => {
    assert.equal(url, gptHome)
    assert.equal(options.body, undefined)
    assert.equal(options.redirect, 'error')
    return html('<title>Seri &amp; Co.</title><button id="ask-seri">Ask Seri</button>')
  })
  assert.equal(ready, true)
})

test('a stale or missing startup record and unrelated services leave the backup available', async () => {
  assert.equal(
    await gptReady(() => {
      throw Error('no status')
    }),
    false,
  )
  assert.equal(await gptReady(() => ({ stage: 'checking-model', model: 'test' })), false)
  assert.equal(
    await gptReady(connected, async () => {
      throw Error('stopped')
    }),
    false,
  )
  assert.equal(await gptReady(connected, async () => html('<title>Other site</title>')), false)
})

test('a theme after "not sure" cannot trigger the stock venue comparison', async () => {
  const history = [{ topic: 'Wedding plans', text: 'Wedding next week', reply: 'Where?' }]
  for (const text of [
    'Not sure yet but we like a dark concert theme with deep blue lighting.',
    'Not sure yet, can you suggest a colour for the flowers?',
    'Tak pasti lagi, saya suka tema minimalis',
  ]) {
    for (const mode of ['offline', 'ollama']) {
      const result = await resolveMessage({ text }, history, mode, async () => ({
        intent: 'wedding_intro',
      }))
      assert.notEqual(result.topic, 'Wedding settings')
      assert.doesNotMatch(result.reply ?? '', /Langkawi/)
    }
  }
})
