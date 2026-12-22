import examples from './examples.json' with { type: 'json' }

const filler = new Set(
  'a an the is are do does be we i us my our you your it me for of in to at what can and on or with from this that how please hi hello hey thanks thank would could like just want know may ask much saya kami kita anda ke tak yang di dan pada boleh korang nak tanya ya hai salam terima kasih'.split(
    ' ',
  ),
)
filler.add('about')
const map = new Map()
for (const day of ['monday', 'tuesday', 'wednesday', 'thursday', 'friday']) {
  map.set(day, 'weekday')
  map.set(day + 's', 'weekday')
}
for (const [base, forms] of Object.entries({
  saturday: 'saturdays',
  sunday: 'sundays',
  weekend: 'weekends',
  weekday: 'weekdays',
  open: 'opening opens opened',
  close: 'closing closes closed shut shuts',
  time: 'times',
  hour: 'hours',
  studio: 'office',
  calculate: 'calculated calculating',
  bring: 'supply bringing',
  plan: 'plans planning planned',
  wedding: 'weddings',
  event: 'events',
  vendor: 'vendors',
  supplier: 'suppliers',
  service: 'services',
  price: 'prices pricing',
  fee: 'fees',
  cost: 'costs',
  rate: 'rates',
  area: 'areas',
  enquiry: 'inquiry enquiries',
  offer: 'provide',
  organise: 'organize',
  book: 'booking',
  month: 'months',
  buka: 'bukak dibuka',
  tak: 'takkk x',
  berapa: 'brp',
  boleh: 'bole',
  saya: 'sy',
  untuk: 'utk',
  di: 'kat',
}))
  for (const form of forms.split(' ')) map.set(form, base)
export const tokenize = (text) =>
  text
    .toLowerCase()
    .normalize('NFKC')
    .match(/[\p{L}\p{N}]+/gu)
    ?.map((t) => map.get(t) ?? t) ?? []
function terms(text) {
  const tokens = tokenize(text)
  const words = tokens.filter((w) => !filler.has(w))
  // Keep "how much" meaningful despite removing common words.
  if (tokens.join(' ').includes('how much')) words.push('how-much')
  return words
}

// Fit a TF-IDF nearest-neighbour model once at startup. Each training question has a topic label.
const corpus = Object.entries(examples).flatMap(([id, lines]) =>
  lines.map((line) => ({ id, tokens: terms(line) })),
)
const frequency = new Map()
const vocabulary = new Map()
for (const { id, tokens } of corpus) {
  if (!vocabulary.has(id)) vocabulary.set(id, new Set())
  for (const word of new Set(tokens)) {
    frequency.set(word, (frequency.get(word) ?? 0) + 1)
    vocabulary.get(id).add(word)
  }
}
function vector(words) {
  const v = new Map()
  for (const word of words) v.set(word, (v.get(word) ?? 0) + 1)
  for (const [w, n] of v)
    v.set(w, n * (1 + Math.log((1 + corpus.length) / (1 + (frequency.get(w) ?? 0)))))
  const length = Math.hypot(...v.values())
  for (const [w, n] of v) v.set(w, n / length)
  return v
}
const training = corpus.map(({ id, tokens }) => ({ id, v: vector(tokens) }))
export function classify(text) {
  const tokens = terms(text)
  const query = vector(tokens)
  const scores = new Map()
  for (const { id, v } of training) {
    let score = 0
    for (const [word, weight] of v) score += weight * (query.get(word) ?? 0)
    scores.set(id, Math.max(scores.get(id) ?? 0, score))
  }
  const [[id, best], [, second]] = [...scores].sort((a, b) => b[1] - a[1])
  const known = tokens.every((t) => vocabulary.get(id).has(t))
  return { id, score: Math.min(1, best), margin: best - second, known }
}
