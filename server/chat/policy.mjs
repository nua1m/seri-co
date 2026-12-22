import faq from '../../src/faq.json' with { type: 'json' }

const normalize = (text) =>
  text.toLowerCase().normalize('NFKC').replace(/[’']/g, '').replace(/\s+/g, ' ').trim()

const headcountWords = new Set(
  'how big large many what whats the a is are there people work works in at for your do you have employ members of core team studio office employees staff staf size number count headcount total permanent to know i can may please hi hey hello korang anda berapa brp ada ramai orang org tetap bilangan jumlah pekerja pasukan kakitangan kerja bekerja kat dekat di sini situ saiz sebenarnya ya eh tu ni semua nak tahu tanya boleh wei weh bro'.split(
    ' ',
  ),
)

// A studio headcount is public. A live roster or a particular event assignment is not.
export function teamIntent(text, previous) {
  const t = normalize(text)
  const staff = /\b(?:staff|staf|employees?|team|crew|kru|pasukan|kakitangan|pekerja|staffing)\b/
  const workplace = /\b(?:people|orang|org)\b.*\b(?:work|kerja|bekerja|studio|office|pejabat)\b/
  const roster =
    /\b(?:shift|on duty|working today|in today|right now|today|tonight|tomorrow|now|bertugas|sekarang|skrg|hari (?:ni|ini)|malam ni|esok|on site|onsite|ditugaskan|assigned|attend|on the day|turn up|turun|datang)\b/
  const followUp =
    previous?.faq === 'team' &&
    /^(?:and |what about |how about |kalau |yang )?(?:today|right now|now|on duty|tomorrow|hari ni|hari ini|sekarang|bertugas|esok)(?: pula)?[?.!]*$/.test(
      t,
    )
  if (followUp) return 'unknown'
  const aboutTeam =
    previous?.faq === 'team' &&
    /\b(?:duty|shift|bertugas|them|of you|daripada|berapa|how many)\b/.test(t)
  if (!staff.test(t) && !workplace.test(t) && !aboutTeam) return
  if (
    /\b(?:(?:talk|speak|chat) (?:to|with)|connect me|(?:bercakap|cakap|sembang|sambung(?:kan)?) (?:dengan|dgn|saya|ke)|hubungi saya|call me|contact me|human please|staff please|staf please)\b/.test(
      t,
    ) &&
    !/\b(?:dont|do not|tak nak|jangan|tak perlu|no need)\b/.test(t)
  )
    return 'human'
  // Leave compound requests to the existing sale and booking checks.
  if (
    /\b(?:quote|quotation|discount|sebut ?harga|diskaun|book|reserve|tempah|slot|availability|semak|check availability|hold)\b/.test(
      t,
    )
  )
    return
  const count =
    /\b(?:how (?:many|big|large)|size|headcount|count|number of|berapa|brp|ramai|bilangan|saiz|jumlah)\b/
  const assignment =
    /\b(?:my|our|untuk|for|at)\b.*\b(?:wedding|event|majlis|kenduri|nikah|pax|tetamu|guests?)\b/.test(t)
  const advice = /\b(?:suggest|recommend|need|perlu|cadang|should|patut)\b/.test(t)
  if (!advice && (roster.test(t) || (assignment && count.test(t)))) return 'unknown'
  // Only short headcount questions bypass the model. Unknown qualifiers, private
  // contact details and questions with a second topic need separate interpretation.
  const words = t.match(/[\p{L}\p{N}]+/gu) ?? []
  if (!words.every((word) => headcountWords.has(word))) return
  if (count.test(t) && (staff.test(t) || workplace.test(t))) return 'team'
}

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
  // "Our caterer cancelled" asks for planning help, not necessarily our cancellation terms.
  if (
    /\b(?:caterer|photographer|supplier|vendor|jurugambar|katering|mak andam)\b.{0,24}\b(?:cancelled|canceled|batal)\b/.test(
      t,
    ) &&
    !/\b(?:refund|policy|charge|deposit|bayaran balik|caj|polisi)\b/.test(t)
  )
    return false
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
export function controlledReply(result, text, previous) {
  const ids = [...new Set(result.sources)]
  if (!ids.some((id) => ['hours', 'reservation', 'fees', 'team'].includes(id))) return
  if (
    ids.length === 1 &&
    ids[0] === 'hours' &&
    previous?.sources?.includes('hours') &&
    /\b(?:sundays?|ahad)\b/i.test(text) &&
    !/\b(?:sat\w*|sabtu|weekend|isnin|monday|friday|jumaat|tuesday|selasa|rabu|wednesday|thursday|khamis)\b/i.test(
      text,
    )
  ) {
    const answer = approved('hours', result.language)
    const sunday = answer.split(/(?<=\.)\s+/).find((line) => /\b(?:sundays?|ahad)\b/i.test(line))
    if (sunday) return sunday
  }
  return ids.map((id) => approved(id, result.language)).join('\n\n')
}
export function unverifiedPolicyClaim(text) {
  return /\b(?:deposits?|refund\w*|cancell?ation\w*|pembatalan|bayaran balik|wang pendahuluan|booking fee|down payment|nonrefundable|fees? (?:are|is)|we (?:charge|open|close)|(?:opening|studio|saturday|sunday|business) hours|(?:open|closed) (?:on|from|at|every)|(?:kami|studio) (?:buka|tutup)|waktu operasi)\b/i.test(
    text,
  )
}

// "Maybe in two weeks" supplies context. A request to check, hold or confirm a date
// is still a booking, including in a message that also says "maybe".
export function planningUpdate(text) {
  const t = normalize(text)
  const tentative =
    /\b(?:maybe|roughly|around|thinking|looking at|aiming|tentative|approximately|rushing|last minute|anggaran|agak|mungkin|rasa(?:nya)?|cadang|lebih kurang|plan(?:ning)?|target|belum pasti)\b/
  const date =
    /\b(?:\d+\s*(?:weeks?|days?|months?|hari|minggu|bulan)|(?:next|this|two|few)\s+(?:weeks?|months?|days?)|(?:satu|dua|tiga|empat) (?:hari|minggu|bulan)|(?:bulan|minggu) depan|(?:january|januari|february|februari|march|mac|april|may|mei|june|jun|july|julai|august|ogos|september|october|oktober|november|december|disember)|\d{1,2}[/-]\d{1,2})\b/
  const request =
    /\b(?:book\w*|reserve\w*|free|available|availability|fit us|take us|squeeze|slot|space|open|confirm\w*|secure|appointment|consultation|check|schedule|pencil|hold|lock|proceed|sign up|ready|tempah\w*|kosong|kekosongan|semak|sahkan|jadual|buka|boleh tak|ada tak|jadi tak|jumpa|boleh ke|ada masa|can we proceed|is that possible|does that work|can it be done|can (you|u|we)|could you|would you)\b/
  return tentative.test(t) && date.test(t) && !request.test(t)
}

export function requestsAvailability(text) {
  const t = normalize(text)
  if (
    /\b(?:not ready|no need|dont|do not|not asking|belum|jangan|tak perlu|tak nak|macam mana|bagaimana|how (?:do|can|early))\b/.test(
      t,
    )
  )
    return false
  return /\b(?:semak|check)\s+(?:(?:the|your|our|tarikh|ada|ada tak)\s+){0,3}(?:date|tarikh|slot|availability|kekosongan|jadual)|\b(?:ada slot|ada kekosongan|slot kosong|masih kosong|tarikh .{0,25}kosong tak|boleh lock tarikh|hold (?:the |our )?\d{1,2} \w+ for (?:me|us))\b/.test(
    t,
  )
}
