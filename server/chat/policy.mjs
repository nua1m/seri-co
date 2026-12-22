import faq from '../../src/faq.json' with { type: 'json' }

const normalize = (text) =>
  text.toLowerCase().normalize('NFKC').replace(/[’']/g, '').replace(/\s+/g, ' ').trim()

// Match a question about the effect of submitting a form, not a request to hold a date.
// An explicit action in another clause takes precedence.
export function policyIntent(text) {
  const t = normalize(text)
  if (
    !/\b(?:dont|do not|dont need|not ready|jangan|tak nak|belum)\b/.test(t) &&
    /\b(?:please|can you|could you|will you|i want to|tolong|boleh awak) (?:book|hold|reserve|secure|tempah)|\bbook (?:me|us)\b/.test(
      t,
    )
  )
    return 'booking'
  if (
    /\b(?:quote|quotation|discount|sebut ?harga|diskaun|agent|speak|cakap|contact me|availability|slot|call me|human|talk to|hubungi|book me|book us|book now)\b/.test(
      t,
    )
  )
    return
  if (
    /\b(?:enquiry|inquiry|form|pertanyaan|borang)\b/.test(t) &&
    /\b(?:does|do|if|will|is|would|adakah|kalau|terus)\b/.test(t) &&
    /\b(?:reserve[ds]?|secure[ds]?|hold[s]?|booked|confirm(?:ed|s)?|tempah|tempahan|tarikh)\b/.test(t)
  )
    return 'reservation'
  if (
    /\b(?:macam mana|bagaimana|apa)\b.*\b(?:proses (?:nak )?tempah(?:an)?|cara (?:nak )?tempah|nak tempah)\b|\b(?:nak tempah|tempahan)\b.*\b(?:macam mana|bagaimana|proses)\b|\b(?:booking process|how (?:do|can) (?:i|we) book)\b/.test(
      t,
    )
  )
    return 'reservation'
  if (
    /\b(?:not ready to book|belum nak tempah)\b/.test(t) &&
    /\b(?:own|sendiri)\b/.test(t) &&
    /\b(?:photographer|vendors?|suppliers?|caterers?|jurugambar)\b/.test(t)
  )
    return 'vendors'
  // Stating an event size before asking for the general fee policy is not a quote request.
  if (
    /(?:^|[.?!] )what does planning cost[?.!]*$/.test(t) &&
    !/\b(?:ready to book|reserve|tempah|appointment)\b/.test(t)
  )
    return 'fees'
}

// The approved material does not specify penalty terms or a deposit amount.
export function unsupportedPolicy(text) {
  const t = normalize(text)
  return (
    /\b(?:refund\w*|cancel\w*|pembatalan|batalkan|batal|pulangan wang|bayaran balik)\b/.test(t) ||
    /\b(?:how much|what(?:s| is)|berapa|amount|percent\w*|kadar|jumlah)\b.{0,60}\bdeposit\b|\bdeposit\b.{0,40}\b(?:berapa|amount|how much|percent\w*|kadar|jumlah|separuh)\b/.test(
      t,
    )
  )
}
export function approved(id, lang) {
  return faq.find((f) => f.id === id)[lang]
}

// The model can select these topics. Only the studio supplies the actual policy text.
export function controlledReply(result) {
  const ids = [...new Set(result.sources)]
  if (!ids.some((id) => ['hours', 'reservation', 'fees'].includes(id))) return
  return ids.map((id) => approved(id, result.language)).join('\n\n')
}
export function unverifiedPolicyClaim(text) {
  return /\b(?:deposits?|refund\w*|cancell?ation\w*|pembatalan|bayaran balik|wang pendahuluan|booking fee|down payment|nonrefundable|fees? (?:are|is)|we (?:charge|open|close)|(?:opening|studio|saturday|sunday|business) hours|(?:open|closed) (?:on|from|at|every)|(?:kami|studio) (?:buka|tutup)|waktu operasi)\b/i.test(
    text,
  )
}
