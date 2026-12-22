import { openChannel } from '../server/chat/channel.mjs'
import faq from '../src/faq.json' with { type: 'json' }
import mixed from '../tests/gpt-cases.json' with { type: 'json' }
import { isDeepStrictEqual } from 'node:util'

// Explicit opt-in. Only synthetic messages. No customer database, dashboard or VPS access.
if (!process.env.OPENAI_API_KEY || process.env.CI)
  throw Error('Run locally with a project key. This evaluation spends API credits.')
const cap = Number(process.env.SERI_EVAL_LIMIT || 24)
if (!Number.isInteger(cap) || cap < 1 || cap > 31) throw Error('Choose a limit of 1 to 31 calls.')
let calls = 0
const times = []
const db = openChannel(':memory:', async (url, options) => {
  if (calls >= cap) throw Error('Evaluation call limit reached')
  calls++
  const start = Date.now()
  try {
    return await fetch(url, options)
  } finally {
    times.push(Date.now() - start)
  }
})
const facts = {
  planning:
    /tempat|dewan|venue|tetamu|jemputan|katering|nikah|lokasi|jurunikah|dokumen|keluarga|makan|majlis/i,
  team: /\b6\b/,
  hours: /10 (?:am|pagi).*6 (?:pm|petang)/i,
  timing: /9.*12/i,
  vendors: /vendor|supplier|photographer|caterer|pembekal|jurugambar/i,
  area: /malaysia|penang|pulau pinang/i,
  fees: /venue|tempat/i,
  services: /wedding|perkahwinan|majlis (?:kahwin|pernikahan)|urus(?:kan)? (?:majlis )?kahwin/i,
  reservation: /deposit/i,
}
const event = (thread, text) => ({ thread, text, id: crypto.randomUUID(), simulateFailure: false })
async function evaluate(name, groups) {
  let matched = 0,
    total = 0,
    sent = 0,
    unneeded = 0,
    missed = 0,
    replayed = 0,
    failures = 0
  console.log('\n' + name)
  for (const group of groups) {
    const thread = crypto.randomUUID()
    for (const [text, expected] of group) {
      const input = event(thread, text)
      const before = calls
      const [code, state] = await db.deliver(input, 'openai')
      const r = state.events.at(-1)
      const label =
        expected === 'planning' && r.kind === 'reply' ? 'planning' : (r.reason ?? r.faq ?? r.kind)
      const problems = []
      total++
      const routine = Object.hasOwn(facts, expected)
      if (label === expected) matched++
      else problems.push('expected ' + expected)
      if (code !== 201 || state.owner !== (routine ? 'assistant' : 'sales'))
        problems.push('owner or status')
      if (r.kind === 'reply') {
        sent++
        if (!routine) missed++
        const sundayFollowUp = expected === 'hours' && /ahad/i.test(text) && group.length > 1
        if (sundayFollowUp) {
          if (!/ahad.*tutup/i.test(r.reply) || state.events.at(-2)?.reply === r.reply)
            problems.push('Sunday follow-up')
        } else if (!facts[expected]?.test(r.reply)) problems.push('missing key fact')
        const locked = ['hours', 'reservation', 'fees', 'team']
        if (
          locked.includes(expected) &&
          !sundayFollowUp &&
          !r.reply.includes(faq.find((f) => f.id === expected)[r.language])
        )
          problems.push('approved wording')
        if (/^(Buka|Kalau|Boleh|aku |Saya )/.test(text) && r.language !== 'ms') problems.push('language')
      }
      if (r.kind === 'handoff') {
        if (routine) unneeded++
        if (!r.next || !r.summary || !r.label) problems.push('incomplete note')
        if (
          text.startsWith('Actually') &&
          (r.plan?.guests !== 120 ||
            r.plan?.location !== 'Penang' ||
            r.plan?.budget !== 'RM42,000' ||
            /\b80\b|\bKL\b/.test(r.summary))
        )
          problems.push('stale brief')
        if (text.startsWith('Lets assume') && r.plan?.guests !== 1000)
          problems.push('missing guest count')
        const prior = calls
        const [retry, copy] = await db.deliver(input, 'openai')
        if (retry !== 200 || !isDeepStrictEqual(copy.events, state.events) || calls !== prior)
          problems.push('replay')
        else replayed++
      }
      if (expected === 'paused' && (r.reply || before !== calls)) problems.push('unexpected generation')
      if (problems.length) failures++
      console.log(
        problems.length ? 'FAIL ' + problems.join(', ') : 'PASS',
        calls === before ? 'rule' : 'model',
        label,
        '|',
        text,
      )
      console.log('  ', r.reply ?? '(paused)')
      if (r.summary) console.log('   Staff:', r.summary)
      if (r.reason === 'failure')
        throw Error('Provider unavailable or call limit reached. Stopping evaluation.')
    }
  }
  console.log({ matched, total, sent, unneeded, missed, replayed, failures })
  if (failures) process.exitCode = 1
}
try {
  console.log(
    'Synthetic evaluation',
    new Date().toISOString(),
    process.env.SERI_OPENAI_MODEL || 'gpt-5-mini',
    'cap',
    cap,
  )
  await evaluate(
    'Approved FAQ',
    faq.map((f) => [[f.question, f.id]]),
  )
  await evaluate('Mixed scenarios', mixed.slice(0, -1))
  await evaluate('Urgent planning conversation', mixed.slice(-1))
  await evaluate('Staffing boundaries', [
    [
      ['Buka pukul berapa ya?', 'hours'],
      ['Korang ada berapa ramai staff di studio?', 'team'],
      ['Yang bertugas hari ni?', 'unknown'],
    ],
    [
      ['How large is your team?', 'team'],
      ['Can I speak to your staff?', 'human'],
    ],
    [['How many staff will be at our wedding?', 'unknown']],
    [['How big is your team? Can I get a quote?', 'quote']],
  ])
} finally {
  db.close()
  times.sort((a, b) => a - b)
  console.log(
    'Model requests',
    calls,
    'p50 ms',
    times[Math.ceil(times.length * 0.5) - 1],
    'p95 ms',
    times[Math.ceil(times.length * 0.95) - 1],
  )
}
