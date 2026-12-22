import { planningUpdate } from './policy.mjs'
import { customerBudget } from './planner.mjs'

// Rebuild from customer messages, including the one that triggers transfer.
// Keep the original text in the transcript. Never parse assistant suggestions as facts.
const places = [
  'KL',
  'Kuala Lumpur',
  'Penang',
  'Pulau Pinang',
  'Shah Alam',
  'Bangi',
  'Petaling Jaya',
  'Johor Bahru',
  'Langkawi',
  'Janda Baik',
  'Melaka',
  'Selangor',
  'Klang Valley',
  'Ipoh',
  'Putrajaya',
  'Kuching',
  'Kota Kinabalu',
  'Seremban',
  'Kuantan',
  'Subang Jaya',
  'Puchong',
  'Kajang',
  'Cyberjaya',
  'PJ',
  'JB',
]
const city = new RegExp('\\b(' + places.join('|') + ')\\b', 'gi')
const months =
  /\b(?:(?:[0-3]?\d\s+)?(?:january|januari|february|februari|march|mac|april|may|mei|june|jun|july|julai|august|ogos|september|october|oktober|november|december|disember)(?:\s+20\d\d)?|(?:this|next) (?:week|month|year)|(?:minggu|bulan|tahun) depan)\b/gi
const headcount =
  /\b(?:(\d{1,3}(?:,\d{3})+|\d{1,5})\s*(?:guests?|orang|pax|people|tetamu)|(?:headcount|guest count|tetamu|guests|pax)\s*(?:is|now|jadi|sekarang|to|:)?\s*(\d{1,5}))\b/gi
const tentative =
  /\b(?:just curious|what if|hypothetically|maybe|might|considering|do you (?:cover|serve)|can you (?:do|plan|travel)|kalau|sekadar tanya|mungkin)\b/i

export function eventPlan(events) {
  const plan = {}
  const inputs = []
  for (const { text } of events) {
    if (!text) continue
    for (const part of text.split(/[.!?;\n]+(?:\s+|$)/)) {
      if (!part.trim()) continue
      if (planningUpdate(part) || tentative.test(part)) {
        const proposed = [...part.matchAll(months)].at(-1)
        if (proposed && planningUpdate(part) && !plan.date) plan.proposedDate = proposed[0]
        if (tentative.test(part) || /\b(?:anggaran|belum pasti|tentative)\b/i.test(part)) continue
      }
      inputs.push({ text: part })
      if (
        /\b(?:no longer|forget|ignore|abaikan|belum ada|tak jadi|belum pasti)\b.*\b(?:venue|location|city|lokasi|tempat)\b/i.test(
          part,
        )
      )
        delete plan.location
      if (/\b(?:forget|ignore|abaikan|belum pasti)\b.*(?:guest count|headcount|tetamu)/i.test(part))
        delete plan.guests
      const counts = [...part.matchAll(headcount)].filter((m) => {
        const after = part.slice(m.index + m[0].length)
        const before = part.slice(0, m.index)
        return (
          !/^\s+(?:staff|staf|kakitangan|pekerja|working|on duty|in your team)\b/i.test(after) &&
          !/\b(?:staf|staff|team|pasukan)\s*$/i.test(before)
        )
      })
      const match = counts.at(-1)
      if (match) {
        const count = Number((match[1] ?? match[2]).replaceAll(',', ''))
        if (count > 0 && !/\d\s*(?:-|to|hingga|sampai)\s*$/i.test(part.slice(0, match.index)))
          plan.guests = count
        else delete plan.guests
      }
      for (const m of part.matchAll(city)) {
        const before = part.slice(0, m.index)
        if (/\b(?:not|bukan|from|dari|instead of)\s*$/i.test(before)) continue
        if (/\b(?:or|atau)\s*$/i.test(before)) {
          delete plan.location
          continue
        }
        plan.location = places.find((place) => place.toLowerCase() === m[0].toLowerCase())
      }
      for (const m of part.matchAll(months)) {
        if (
          !/^(?:may|mac)$/i.test(m[0]) ||
          /\b(?:in|bulan|pada|this|next)\s*$/i.test(part.slice(0, m.index))
        ) {
          plan.date = m[0]
          delete plan.proposedDate
        }
      }
    }
  }
  const budget = customerBudget('', inputs)
  if (budget) plan.budget = budget
  return plan
}

export function salesBrief(history, text) {
  const plan = eventPlan([...history, { text }])
  const topics = [...new Set(history.map((h) => h.topic).filter(Boolean))].slice(-3)
  const context = history.at(-1)?.context
  const details = [
    plan.budget && 'Customer budget ' + plan.budget,
    plan.location,
    plan.date || (plan.proposedDate && 'Tentative ' + plan.proposedDate),
    plan.guests && plan.guests + ' guests',
  ].filter(Boolean)
  // If there are structured facts, do not mix in the model's earlier headcount or venue.
  const prior = topics.length
    ? 'Discussed ' + topics.join(', ') + '.'
    : !details.length &&
        context &&
        !/\b(?:change|actually|forget|ignore|abaikan|silap|instead)\b/i.test(text)
      ? context
      : ''
  const excerpt = text.length > 160 ? text.slice(0, 76) + '…' + text.slice(-80) : text
  const summary = [
    details.length ? details.join(' · ') + '.' : '',
    prior,
    'Lead wrote “' + excerpt + '”',
  ]
    .filter(Boolean)
    .join(' ')
  return { plan, summary }
}
