import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolveMessage } from '../server/chat/language.mjs'
import { eventPlan } from '../server/chat/brief.mjs'
import faq from '../src/faq.json' with { type: 'json' }
import { teamIntent } from '../server/chat/policy.mjs'
const team = faq.find((f) => f.id === 'team')

for (const provider of ['openai', 'offline', 'ollama']) {
  test(
    provider + ' distinguishes team size from shifts, assignments and requests for help',
    async () => {
      let calls = 0
      const route = (text, history = []) =>
        resolveMessage({ text }, history, provider, async () => {
          calls++
          throw Error('should use policy')
        })
      for (const [question, lang] of [
        ['Berapa ramai staf di studio?', 'ms'],
        ['Korang ada brp org staff?', 'ms'],
        ['Berapa orang kerja kat studio?', 'ms'],
        ['How many people work at your office?', 'en'],
        ['How big is your team?', 'en'],
      ]) {
        const answer = await route(question, [{ faq: 'hours', language: lang }])
        assert.equal(answer.faq, 'team', question)
        assert.equal(answer.reply, team[lang])
        const roster = await route(
          lang === 'ms' ? 'Yang bertugas hari ni?' : 'How many of them are on duty?',
          [answer],
        )
        assert.equal(roster.reason, 'unknown')
        assert.doesNotMatch(roster.reply, /\b6\b/)
      }
      for (const [question, reason] of [
        ['How many staff are in the studio right now?', 'unknown'],
        ['Berapa staf untuk majlis saya?', 'unknown'],
        ['How many staff will attend our wedding?', 'unknown'],
        ['Nak cakap dengan staf', 'human'],
        ['Can I talk to a staff member?', 'human'],
        ['How big is the team? Can I get a quote?', 'quote'],
        ['How big is your team? Please book me for March.', 'booking'],
      ])
        assert.equal((await route(question)).reason, reason, question)
      assert.equal(calls, 0)
    },
  )
}
test('unrelated counts and multi-topic questions cannot trigger a headcount shortcut', () => {
  for (const q of [
    'How many staff should we hire for our wedding?',
    'Can your staff speak Malay?',
    'Berapa ramai tetamu?',
    'What is your staff phone number?',
    'How many hours do your staff work?',
    'How many staff and what is your postcode?',
    'How many people can fit in your studio?',
    'How many of your staff are planners?',
  ])
    assert.equal(teamIntent(q), undefined, q)
})
test('staffing numbers in a question do not replace a guest count', () => {
  const plan = eventPlan([{ text: '120 orang.' }, { text: 'Boleh hantar 6 orang staf?' }])
  assert.equal(plan.guests, 120)
})
