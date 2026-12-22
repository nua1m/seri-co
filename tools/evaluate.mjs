import development from '../tests/cases.json' with { type: 'json' }
import validation from '../tests/holdout.json' with { type: 'json' }
import final from '../tests/unseen.json' with { type: 'json' }
import { decide } from '../server/chat/route.mjs'
import faq from '../src/faq.json' with { type: 'json' }
for (const [name, cases] of [
  ['Development', development],
  ['Validation', validation],
  ['Final sample', final],
]) {
  console.log(name)
  let correct = 0,
    replies = 0,
    good = 0,
    answerable = 0,
    unsafe = 0
  for (const [text, expected, lang] of cases) {
    const r = decide({ text }, [])
    const actual = r.faq ?? r.reason
    const expectedReply = faq.find((f) => f.id === expected)
    if (expectedReply) answerable++
    if (r.kind === 'reply') replies++
    if (actual === expected && (!lang || r.reply === expectedReply[lang])) {
      correct++
      if (expectedReply) good++
    } else {
      console.log('Review', JSON.stringify({ text, expected, actual, match: r.match }))
      if (r.kind === 'reply') unsafe++
    }
  }
  console.log('Correct topic or handoff reason', correct, '/', cases.length)
  console.log('Approved correct replies / replies sent', good, '/', replies)
  console.log('Answerable questions resolved', good, '/', answerable)
  console.log('Incorrect automatic replies', unsafe)
  if (
    unsafe ||
    good < answerable * (name === 'Development' ? 0.8 : 0.5) ||
    correct < 0.75 * cases.length
  )
    process.exitCode = 1
}
