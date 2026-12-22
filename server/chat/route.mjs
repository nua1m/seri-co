import {
  planningUpdate,
  requestsAvailability,
  policyIntent,
  teamIntent,
  unsupportedPolicy,
  approved,
} from './policy.mjs'
import faq from '../../src/faq.json' with { type: 'json' }
import { salesBrief } from './brief.mjs'
import { classify, tokenize } from './model.mjs'

const reasons = {
  human: ['Requested a person', 'Introduce yourself and ask how you can help.'],
  quote: [
    'Custom quote or discount',
    'Confirm the venue, guest count, date and budget before preparing a proposal.',
  ],
  booking: [
    'Booking or date request',
    'Confirm the event date and venue. Check availability before offering a slot.',
  ],
  unknown: [
    'Outside the approved FAQ',
    'Check the unanswered question with the studio and reply personally.',
  ],
  failure: ['AI unavailable', 'Answer the pending question manually and check the classifier.'],
}
const cues = {
  hours: /\b(open|close|hour|buka|tutup|operasi|visit)\b|weekend time/,
  area: /\b(where|area|located|based|outside|malaysia|kawasan|mana|lokasi|luar)\b/,
  timing: /\b(advance|early|before|ahead|when|lead time|awal|sebelum|bila)\b/,
  fees: /\b(price|fee|cost|rate|charge|how much|harga|kos|caj|yuran)\b/,
  vendors: /\b(own|outside|sendiri)\b/,
  services:
    /\b(service|events?|wedding|styling|specialise|servis|perkhidmatan|majlis|acara)\b|what do you do/,
  reservation: /\b(enquiry|pertanyaan|borang|form)\b/,
}
const malay =
  /\b(staf|pekerja|kakitangan|pasukan|aku|kawen|anggaran|terima kasih|tq|selamat|assalamualaikum|saya|kami|boleh|berapa|harga|kos|caj|yuran|pakej|kahwin|perkahwinan|majlis|tarikh|tempah|diskaun|buka|sabtu|ahad|jam|hari|tutup|waktu|apa|mana|bila|ada|tak|nak|tolong|dengan|hubungi|sendiri|pertanyaan|acara|perkhidmatan|korang|hai|salam|kawasan)\b/
function direct(text) {
  if (
    /\b(human|someone|person|representative|agent|sales|manusia|orang sebenar|ejen|call me|hubungi|telefon|bercakap|cakap|talk|speak|chat with|connect me|contact me|planner please)\b/.test(
      text,
    )
  )
    return 'human'
  if (
    /\b(quote|quotation|discount|cheaper|negotiate|custom|deal|special price|budget|bajet|sebut harga|diskaun|murah|kurang|nego|potongan|promosi)\b/.test(
      text,
    ) ||
    (/\d|guests?|pax|tetamu/.test(text) && cues.fees.test(text))
  )
    return 'quote'
  if (
    /\b(available|availability|slot|appointment|consultation|free on|kekosongan|kosong|temujanji|jumpa|confirm my booking|nak booking)\b/.test(
      text,
    )
  )
    return 'booking'
  const policy = cues.reservation.test(text) && /\b(does|is|adakah|terus)\b/.test(text)
  const timeline =
    cues.timing.test(text) && !/\b(book me|can i book|want to book|nak tempah)\b/.test(text)
  if (
    /\b(book|reserve|tempah|secure|hold|lock|schedule|sign up|proceed|ready to|tempahan)\b/.test(text) &&
    !timeline &&
    !policy
  )
    return 'booking'
}

export function languageFor(text, history) {
  const normalized = tokenize(text).join(' ')
  if (malay.test(normalized) || /\b(perancang|ejen|bolehkah|tolong|diskaun)\b/.test(normalized))
    return 'ms'
  if (/\b(i|my|you|please|can|we|the|want|book me|talk|speak|ready)\b/.test(normalized)) return 'en'
  return history.at(-1)?.language ?? 'en'
}
export function handoff(history, text, language, reason, match) {
  const [label, next] = reasons[reason]
  const { summary, plan } = salesBrief(history, text)
  const customPrice = reason === 'quote' && !/\b(discount|diskaun|nego|cheaper)\b/i.test(text)
  const acknowledgement =
    reason === 'unknown'
      ? language === 'ms'
        ? 'Saya kurang pasti. Saya dah minta perancang kami semak untuk anda.'
        : 'I’m not sure about that. I’ve asked our planning team to check.'
      : language === 'ms'
        ? customPrice
          ? 'Saya dah minta perancang kami sediakan sebut harga untuk majlis ini.'
          : 'Saya dah sampaikan mesej ini kepada perancang kami.'
        : customPrice
          ? 'We price each event individually. I’ve sent your plans for a quote.'
          : 'I’ve shared your message with our planning team.'
  return {
    kind: 'handoff',
    reason,
    label,
    next,
    summary,
    plan,
    match,
    language,
    reply: acknowledgement,
  }
}

export function weddingIntro(language) {
  return {
    kind: 'reply',
    topic: 'Wedding plans',
    language,
    reply:
      language === 'ms'
        ? 'Tahniah! Kami boleh bantu anda merancang perkahwinan. Dah ada tempat pilihan, atau masih mencari idea?'
        : 'Congratulations! We’d love to help you plan your wedding. Do you have a venue in mind, or are you still exploring options?',
  }
}

// Track which question the studio already asked, including conversations from the previous build.
export function weddingIdeas(language) {
  return {
    kind: 'reply',
    topic: 'Wedding settings',
    language,
    reply:
      language === 'ms'
        ? 'Kalau suka suasana mesra, saya cadangkan majlis di taman seperti di Janda Baik. Kalau suka pemandangan laut, bayangkan majlis di tepi pantai Langkawi waktu matahari terbenam. Anda lebih suka taman atau pantai?'
        : 'For a relaxed dinner with family, I’d start with a garden setting like our Janda Baik wedding. If you’d love a sunset ceremony, take a look at our Langkawi beach wedding. Which feels more like you, a garden or the coast?',
  }
}

// An uncertain opening can be followed by a very specific design preference.
// Only suggest generic settings when the entire message asks where to start.
const ideaWords = new Set(
  'i m im we re am yet idk not sure still thinking no idea ideas any what do u you would could can where should begin start suggest suggestion suggestions recommend please for a venue wedding saya kami tak pasti lagi masih fikir apa boleh cadang cadangan ada tempat majlis'.split(
    ' ',
  ),
)
export function generalIdeas(text) {
  const words = tokenize(text).join(' ')
  return (
    /\b(idk|not sure|still thinking|no idea|suggest|suggestions?|recommend|ideas?|begin|start|cadang|cadangan|tak pasti|masih fikir)\b/.test(
      words,
    ) && words.split(' ').every((word) => ideaWords.has(word))
  )
}

function planningFollowUp(normalized, history, language) {
  if (!history.some((e) => e.topic === 'Wedding plans')) return
  if (
    /\b(price|cost|fees?|quote|harga|deposit|refund|postcode|catering|cancel|payment|package|pakej|hours?|open|vendor|policy|budget|tarikh|date|insurance)\b/.test(
      normalized,
    )
  )
    return
  const last = history.at(-1)
  const ideas = history.some((e) => e.topic === 'Wedding settings')
  const garden = /\b(garden|taman|janda baik)\b/.test(normalized)
  const coast = /\b(coast|seaside|beach|langkawi|pantai)\b/.test(normalized)
  const preferenceWords =
    'i we a the maybe prefer love like want sounds nice great please d go with for us saya suka lebih pilih majlis di garden wedding taman janda baik beach coast seaside langkawi pantai one better lovely good then ceremony saja la je lah tu'.split(
      ' ',
    )
  const preferenceOnly = normalized.split(' ').every((word) => preferenceWords.includes(word))
  if ((ideas || last?.topic === 'Wedding plans') && garden !== coast && preferenceOnly) {
    const topic = garden ? 'Garden wedding' : 'Beach wedding'
    if (history.some((e) => e.topic === topic)) return
    const en = garden
      ? 'For a garden wedding, I’d look for a shaded ceremony spot and a covered dining area in case it rains.'
      : 'For a beach wedding, I’d plan the ceremony close to sunset and keep dinner nearby so guests can walk over.'
    const ms = garden
      ? 'Untuk majlis di taman, saya cadangkan tempat yang teduh dan ruang makan berbumbung jika hujan.'
      : 'Untuk majlis di pantai, saya cadangkan waktu matahari terbenam dan tempat makan yang berdekatan.'
    return {
      kind: 'reply',
      topic,
      language,
      reply:
        language === 'ms'
          ? ms + ' Nak tahu bila patut mula merancang?'
          : en + ' Would you like a planning timeline?',
    }
  }
  if (
    /^(Garden|Beach) wedding$/.test(last?.topic) &&
    /^(yes|yes please|please|sure|ok|okay|ya|boleh|nak)$/.test(normalized)
  ) {
    const item = faq.find((row) => row.id === 'timing')
    return {
      kind: 'reply',
      faq: item.id,
      topic: item.title,
      language: last.language,
      reply: item[last.language],
    }
  }
  if (!ideas && generalIdeas(normalized)) return weddingIdeas(language)
}

// A model can nominate an FAQ. Only policy code can send its approved wording.
export function decide(event, history, predict = classify) {
  const { text, simulateFailure } = event
  const normalized = tokenize(text).join(' ')
  const language = malay.test(normalized) ? 'ms' : 'en'
  const transfer = (reason, match) => handoff(history, text, language, reason, match)
  const social = (en, ms) => ({ kind: 'reply', language, reply: language === 'ms' ? ms : en })
  if (
    /^(hi+|hello+|hey|good morning|good evening|good afternoon|hai|salam|assalamualaikum|selamat pagi|selamat petang)( seri)?$/.test(
      normalized,
    )
  ) {
    return social(
      'Hi there! Are you planning a wedding, a private celebration or a corporate event?',
      'Hai! Anda merancang perkahwinan, majlis persendirian atau acara korporat?',
    )
  }
  if (/^(thanks|thank you|thank you so much|thanks seri|terima kasih|tq|ok thanks)$/.test(normalized)) {
    return social(
      'You’re welcome! Is there anything else you’d like to know?',
      'Sama-sama! Ada lagi yang saya boleh bantu?',
    )
  }
  if (unsupportedPolicy(text)) return transfer('unknown')
  const team = teamIntent(text, history.at(-1))
  if (team === 'human' || team === 'unknown') return handoff(history, text, language, team)
  const intent = policyIntent(text) ?? team
  if (intent === 'booking' || requestsAvailability(text)) return transfer('booking')
  if (intent && !simulateFailure)
    return {
      kind: 'reply',
      language,
      faq: intent,
      topic: faq.find((item) => item.id === intent).title,
      reply: approved(intent, language),
    }
  const reason = direct(normalized.replace(/\b\d+\s+orang\b/g, 'tetamu'))
  if (reason) return transfer(reason)
  if (!simulateFailure && planningUpdate(text)) {
    return social(
      'Start with the guest count and venue so you can settle the layout and catering first. Is the venue sorted?',
      'Saya cadangkan tetapkan jumlah tetamu dulu supaya senang pilih ruang dan susun katering. Tempat dah ada ke?',
    )
  }
  const last = history.at(-1)
  const followUp = planningFollowUp(normalized, history, language)
  if (followUp) return followUp
  const startsPlanning =
    /\b(get married|getting married|planning (our|my|a) wedding|plan (our|my|a) wedding|nak kahwin|nak berkahwin)\b/.test(
      normalized,
    )
  const asksForHelp =
    /\b(can (u|you) help( us| me)?|need (some )?help|boleh (tolong|bantu)( saya| kami)?)$/.test(
      normalized,
    )
  if (
    startsPlanning &&
    (asksForHelp ||
      /^(hi |hello )?(im |i m |we re |we are |i am )?(plan to get married|getting married|nak kahwin|nak berkahwin)( next year| net year| tahun depan)?$/.test(
        normalized,
      )) &&
    !/\b(price|fees?|cost|harga|refund|cancel|deposit|postcode|guests?|pax|catering)\b/.test(normalized)
  )
    return history.some((e) => e.topic === 'Wedding plans')
      ? history.some((e) => e.topic === 'Wedding settings')
        ? transfer('unknown')
        : weddingIdeas(language)
      : weddingIntro(language)
  if (
    last?.topic === 'Wedding plans' &&
    /^(no|nope|not yet|still (looking|exploring)( options)?|belum|belum lagi|masih mencari)$/.test(
      normalized,
    )
  ) {
    const lang = last.language
    const answer = faq.find((row) => row.id === 'timing')
    return { kind: 'reply', faq: 'timing', topic: answer.title, language: lang, reply: answer[lang] }
  }
  const contextual =
    last?.faq === 'hours' &&
    /^(and |what about |how about |kalau )?(sunday|saturday|ahad|sabtu)( pula)?$/.test(normalized)
  const query = contextual
    ? language === 'ms'
      ? 'buka hari ' + normalized.split(' ').find((t) => ['sabtu', 'ahad'].includes(t))
      : 'are you open on ' + normalized.split(' ').at(-1)
    : text
  let result
  try {
    if (simulateFailure) throw new Error('Simulated classifier failure')
    result = predict(query)
    if (!result || !Number.isFinite(result.score) || !Number.isFinite(result.margin) || !cues[result.id])
      throw Error()
  } catch {
    return transfer('failure')
  }
  const { id, score, margin, known } = result
  const match = { id, score: +score.toFixed(3), margin: +margin.toFixed(3), known, contextual }
  const item = faq.find((row) => row.id === id)
  if (!item || score < 0.48 || margin < 0.12 || !known || !cues[id].test(tokenize(query).join(' ')))
    return transfer('unknown', match)
  return { kind: 'reply', faq: id, topic: item.title, language, reply: item[language], match }
}
