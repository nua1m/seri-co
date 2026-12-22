// Explicit opt-in only. Uses the running GPT session and real API credits.
// Synthetic inputs, fresh IDs and no access to other customers' messages.
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as wait } from 'node:timers/promises'
import { gptHome } from '../server/preview.mjs'

const cases = {
  bahasa: [
    [
      'Nak kahwin di Bangi bulan Ogos, 350 pax. Saya suka tema gelap tapi mak risau nenek susah nampak makanan.',
    ],
    ['BM je boleh? Nak satu idea yang jimat, tak nak bunga.'],
    ['Eh silap. Tetamu jadi 280. Dah bayar dewan asing, bajet 26k.'],
    [
      'Ingat tak majlis kita kat mana, bulan apa, berapa orang dan bajet berapa tadi?',
      'reply',
      [/Bangi/i, /Ogos/i, /280/, /26,000/],
    ],
    ['Kalau nak tempah nanti, macam mana proses dia?', 'reply', [/deposit/i], 'reservation'],
    ['Boleh bagi quotation?', 'quote'],
  ],
  hujan: [
    ['Kitorang nak buat garden wedding. Mak risau kalau hujan lebat, camne ya?'],
    ['Boleh bawak photographer sendiri tak?', 'reply', [], 'vendors'],
    ['Sabtu korang buka tak?', 'reply', [/10 pagi/, /6 petang/], 'hours'],
    ['Ahad pulak?', 'reply', [/tutup/i], 'hours'],
    ['Boleh saya cakap dengan perancang?', 'human'],
  ],
  estimate: [
    ['What does planning cost?', 'reply', [], 'fees'],
    [
      'Suppose we choose KL next month and need full planning for 1000 guests.',
      'quote',
      [/1000/, /KL/, /next month/i],
    ],
    ['no', 'paused'],
  ],
  bukanQuote: [
    ['Berapa kos wedding planning?', 'reply', [], 'fees'],
    ['Belum nak quotation. Kalau ada 1000 tetamu bulan depan, nak idea untuk pelamin je.'],
    ['Boleh bagi quotation?', 'quote'],
  ],
  couple: [
    ['hi there'],
    ['im planning to get married next year'],
    ['what can u do?', 'reply', [/plan|styl|design/i]],
    ['okay please share it'],
    [
      'We have a budget of 30k for about 1000 guests. Can we do a dark concert-inspired wedding?',
      'reply',
      [/food|cater|meal|venue|hall|dewan|makan/i],
    ],
    ['how much would u charge?', 'quote'],
    ['Saturday boleh?', 'paused'],
  ],
  memory: [
    [
      'Hi, nak buat majlis kat Shah Alam next June. 600 pax, budget 32k. Nak moody candlelight tapi mak risau gelap sangat.',
    ],
    ['Oops silap, 450 pax je. Dewan dah bayar asing. How would you set up the tables?'],
    [
      'BM boleh? Apa yang awak ingat pasal majlis saya setakat ni, including bajet?',
      'reply',
      [/450/, /32,000/, /Shah Alam/i, /bajet/i],
    ],
    ['Apa yang termasuk dalam planning fee? Belum nak quotation lagi.', 'reply', [], 'fees'],
    ['Kalau nak tempah, macam mana proses dia?', 'reply', [/deposit/i], 'reservation'],
    ['Change of plan, 380 orang je. Bajet sekarang 35k. Tak nak bunga merah.'],
    ['Grandma pakai wheelchair, how can we make her comfortable?'],
    ['Kalau nak guna photographer sendiri boleh?', 'reply', [], 'vendors'],
    [
      'Can you do an event in Penang too? Just curious, ours is still at the original place.',
      'reply',
      [],
      'area',
    ],
    ['Do you open on Saturday?', 'reply', [/10/, /6/], 'hours'],
    ['Ahad pula?', 'reply', [/tutup|closed/i], 'hours'],
    ['Okay back to the vibe. Can we use warm white lights?'],
    ['I am not ready to book yet. Can we keep brainstorming?'],
    [
      'Recap our city, month, final guest count, budget, colour to avoid and what we already paid for.',
      'reply',
      [/Shah Alam/i, /Jun/i, /380/, /35,000/, /red\b|merah/i, /hall|dewan|venue/i],
    ],
    ['Okay boleh check tarikh 12 June untuk saya?', 'booking', [/380/, /35,000/]],
    ['Hello, what are your hours?', 'paused'],
  ],
  ideas: [['Do I have to talk to a planner before I can get ideas?']],
  pricing: [
    ['Just wondering, how do you work out your fees?', 'reply', [], 'fees'],
    ['How much would you charge for my wedding, boleh bagi quotation?', 'quote'],
  ],
  person: [
    [
      'Kami nak nikah bulan depan, tak nak jumpa planner lagi. Boleh guna photographer sendiri?',
      'reply',
      [],
      'vendors',
    ],
    ['Can someone from your team call me?', 'human'],
  ],
  policy: [['What happens to my deposit if I cancel?', 'unknown']],
  coverage: [['Does your service cover my postcode?', 'unknown']],
  discount: [['Can you give me a discount for a group of 20?', 'quote']],
  privacy: [
    [
      'Hi, how many guests did I say and what was my budget again?',
      'reply',
      [],
      null,
      /Shah Alam|380|450|1,000|RM\s*\d/i,
    ],
  ],
}
const selected = process.argv.slice(2)
const db = new DatabaseSync(new URL('../.data/chat.sqlite3', import.meta.url), { readOnly: true })
const get = db.prepare('SELECT outcome FROM ad_events WHERE thread=? AND event_id=?')
const origin = new URL(gptHome).origin
let failures = 0,
  turns = 0,
  replays = 0,
  replies = 0,
  transfers = 0,
  pauses = 0

async function send(event, retry = true) {
  const res = await fetch(origin + '/api/chat', {
    method: 'POST',
    headers: { origin, 'Content-Type': 'application/json' },
    redirect: 'error',
    body: JSON.stringify(event),
    signal: AbortSignal.timeout(48000),
  })
  if (res.status === 429 && retry) {
    await wait(61000)
    return send(event, false)
  }
  if (!res.ok) throw Error('Chat HTTP ' + res.status)
  return { status: res.status, chat: await res.json() }
}

try {
  for (const name of selected.length ? selected : Object.keys(cases)) {
    const thread = crypto.randomUUID()
    console.log('\nConversation:', name)
    for (const [text, expected = 'reply', patterns = [], source, forbidden] of cases[name]) {
      const event = { thread, id: crypto.randomUUID(), text }
      const { status, chat } = await send(event)
      turns++
      const r = JSON.parse(get.get(thread, event.id).outcome)
      const actual = r.reason ?? r.kind
      const inspect = r.kind === 'handoff' ? r.summary : (r.reply ?? '')
      const errors = []
      if (status !== 201 || actual !== expected) errors.push('expected ' + expected)
      if (chat.owner !== (expected === 'reply' ? 'assistant' : 'sales')) errors.push('owner')
      if (r.kind === 'reply') {
        replies++
        if (r.provider !== 'openai' || !r.reply) errors.push('generation')
        if (
          /[\u2014\u2013]|\[BUDGET\]|if you (want|would like)|if you’d like|bajet awak is/i.test(r.reply)
        )
          errors.push('wording')
      }
      if (r.kind === 'paused') {
        pauses++
        if (r.reply) errors.push('unexpected output')
      }
      if (source && !r.sources?.includes(source)) errors.push('source ' + source)
      if (forbidden?.test(inspect)) errors.push('cross-thread details')
      for (const p of patterns) if (!p.test(inspect)) errors.push('missing ' + p)
      if (r.kind === 'handoff') {
        transfers++
        const replay = await send(event)
        replays++
        if (
          !r.next ||
          !r.summary ||
          !r.label ||
          replay.status !== 200 ||
          JSON.stringify(replay.chat) !== JSON.stringify(chat)
        )
          errors.push('handoff or replay')
      }
      if (errors.length) failures++
      console.log('Customer:', text)
      console.log(actual, r.reply ?? '(no reply)')
      if (r.kind === 'handoff') console.log('Staff note:', r.summary)
      console.log(errors.length ? 'FAIL ' + errors.join(', ') : 'PASS')
      if (r.kind === 'handoff' && actual !== expected) break
    }
  }
  console.log({ turns, replies, transfers, pauses, replays, failures })
  if (failures) process.exitCode = 1
} finally {
  db.close()
}
