const statedBudget =
  /\b(?:budget|bajet|we can spend|i can spend|kami boleh belanja)\b(?:\s+(?:of|is|was|now|to|it|kami|saya|kita|dah|baru|sekitar|around|about|roughly|max|jadi|update|sekarang|naik|turun|ke|dalam|lebih kurang))*\s*[:=]?\s*(?:rm|myr)?\s*(\d{1,3}(?:,\d{3})+|\d{1,7})(\.\d{1,2})?\s*(k|ribu)?\b/gi

export function hideBudgetInRecap(text) {
  return text
    .replace(/\bbajet (?:awak|anda)\s+(?=rm\s*\d)/gi, 'bajet ')
    .replace(statedBudget, (mention, amount, fraction, suffix, index, source) => {
      if (
        !customerBudget(mention, []) ||
        /^\s*(?:guests?|pax|tetamu|orang)\b/i.test(source.slice(index + mention.length))
      )
        return mention
      return /^bajet/i.test(mention) ? 'bajet dah dicatat' : 'budget already recorded'
    })
}

// Only recognise explicit customer-stated limits. Never pull amounts from generated replies.
export function customerBudget(text, history) {
  const messages = [...history.map((e) => e.text), text]
  for (const message of messages.reverse()) {
    if (!message || !/\b(budget|bajet|we can spend|i can spend|kami boleh belanja)\b/i.test(message))
      continue
    if (
      /\b(?:forget|ignore|abaikan|lupakan|no fixed|belum ada|tak ada)\b.{0,12}\b(?:budget|bajet)\b/i.test(
        message,
      )
    )
      return
    const amounts = [...message.matchAll(statedBudget)]
    if (!amounts.length) continue
    const match = amounts.at(-1)
    const suffix = message.slice(match.index + match[0].length)
    if (/^\s*(?:[-–]|\b(?:to|hingga|sampai|atau|or|pax|guests?|tetamu|usd|sgd)\b)/i.test(suffix)) return
    const amount = Number(match[1].replaceAll(',', '') + (match[2] || '')) * (match[3] ? 1000 : 1)
    if (Number.isSafeInteger(amount) && amount > 0 && amount < 10000000)
      return 'RM' + amount.toLocaleString('en-US')
    return
  }
}

// The server owns the one monetary sentence. GPT can still describe the rest of the plan.
export function recallBudget(text, history) {
  if (/\b(quote|charge|pricing|sebut harga|quotation|harga|fees?|costs?)\b/i.test(text)) return
  // "Tema ringkas" means simple styling. "Ringkaskan" asks for a summary.
  const summary = /\b(recap|ringkaskan|ringkasan|rumuskan|summari[sz]e)\b/i.test(text)
  const mentionsBudget = /\b(budget|bajet)\b/i.test(text)
  const remembering =
    /\b(remember|recall|remind|what was|what is my|what did|how much did|again|ingat|tadi|berapa|setakat ni)\b/i.test(
      text,
    )
  if (!summary && !(mentionsBudget && remembering && !customerBudget(text, []))) return
  return customerBudget(text, history)
}

export function plannerCopy(reply, recall, language) {
  const clean = reply
    .trim()
    .replace(/(\d)\s*[—–]\s*(?=\d)/g, language === 'ms' ? '$1 hingga ' : '$1 to ')
    .replace(/\s*(?:[—–]|--+)\s*/g, ', ')
    .replace(/([.!?,])\s*,\s*/g, '$1 ')
  if (/\[BUDGET\]/i.test(clean)) return ''
  if (!recall) return clean
  const fact = language === 'ms' ? 'Bajet awak ' + recall + '.' : 'Your budget is ' + recall + '.'
  return [clean, fact].filter(Boolean).join(' ')
}
