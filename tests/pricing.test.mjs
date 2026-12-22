import assert from 'node:assert/strict'
import test from 'node:test'
import { converse } from '../server/chat/conversation.mjs'
import { pricingFollowUp } from '../server/chat/pricing.mjs'

const fee = { text: 'What does planning cost?', faq: 'fees', sources: ['fees'] }
const brief =
  'Suppose we choose KL next month and need full planning for 1000 guests.'
test('a tailored pricing follow-up uses the preceding FAQ and stays in the handoff notes', async () => {
  const result = await converse({ text: brief }, [fee])
  assert.equal(result.reason, 'quote')
  assert.match(result.reply, /quote/)
  assert.match(result.summary, /KL.*next month.*1000 guests/)
  assert.equal(pricingFollowUp(brief, []), false)
  assert.equal(pricingFollowUp(brief, [fee, { text: 'different topic', faq: 'hours' }]), false)
  assert.equal(
    pricingFollowUp('Kalau majlis 800 orang bulan depan, uruskan semua?', [
      { text: 'Berapa kos?', sources: ['fees'] },
    ]),
    true,
  )
})
test('exploration and other FAQ questions after pricing do not force a quote', () => {
  for (const text of [
    'We have a budget of RM30k',
    '1000 guests next month. Can we bring our photographer?',
    'Just ideas for 1000 guests next month please',
    'Belum nak quotation. Kalau 500 pax, tema apa sesuai?',
    'How many tables for 1000 guests next month?',
    'What if we have 300 guests and rain?',
  ])
    assert.equal(pricingFollowUp(text, [fee]), false, text)
})
test('a direct bilingual quote request or a price for a brief goes straight to sales', async () => {
  for (const text of [
    'How much would you charge for my wedding, boleh bagi quotation?',
    'Nak sebutharga',
    'Boleh bagi quote?',
  ]) {
    const result = await converse({ text }, [])
    assert.equal(result.reason, 'quote')
    assert.match(result.reply, /sebut harga|quote/)
  }
  const result = await converse({ text: 'how much would u charge?' }, [
    { customerBudget: 'RM30,000', text: 'Budget 30k, 1000 guests' },
  ])
  assert.equal(result.reason, 'quote')
})
