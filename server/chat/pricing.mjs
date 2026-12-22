// "How is pricing calculated?" is a policy question. "What does it cost?"
// followed by a concrete event brief is a request to price that event.
export function pricingFollowUp(text, history) {
  const last = history.at(-1)
  if (
    last?.customerBudget &&
    /^(?:so |then )?(?:how much (?:would|will|do) (?:u|you) charge|how much (?:would|will) (?:it|that) cost|berapa (?:awak|you) caj)(?: for (?:us|this|that|my wedding))?[?.! ]*$/i.test(
      text.trim(),
    )
  )
    return true
  if (!last || !(last.faq === 'fees' || last.sources?.includes('fees'))) return false
  if (!/\b(costs?|how much|how expensive|what.*charge|berapa|harga|kos|price)\b/i.test(last.text))
    return false
  const t = text.toLowerCase().normalize('NFKC').replace(/[’']/g, '').replace(/\s+/g, ' ')
  if (
    /\b(not ready|no quote|no quotation|no need|not (?:asking|looking)|just sharing|dont|do not|without a quote|just (ideas|exploring|brainstorming)|belum|jangan|tak (nak|mahu|perlu)|bukan|idea|ideas|suggest|recommend|can (we|i) (bring|use|have)|boleh (guna|bawa)|how many|how early|how do|when should|what time|are you open|do you cover|do you offer|rain|hujan|theme|tema|macam mana|berapa (meja|awal)|tips|seating|layout|vendor sendiri)\b/.test(
      t,
    )
  )
    return false
  const guests = /\b\d[\d,]*\s*(guests?|people|persons?|pax|tetamu|orang)\b/.test(t)
  const scope =
    /\b(full planning|full service|handle (it all|everything|all)|plan (it all|everything)|styling only|urus(kan)? (semua|semuanya)|semua sekali|pakej penuh|perancangan penuh)\b/.test(
      t,
    )
  const when = /\b((next|this) (week|month|year)|bulan depan|minggu depan|tahun depan|20\d\d)\b/.test(t)
  const scenario =
    /\b(assume|what if|say we|lets say|suppose|kalau|katakan|andaikan|for my wedding|untuk majlis saya)\b/.test(
      t,
    )
  return (guests && (scope || when || scenario)) || (scope && when)
}
