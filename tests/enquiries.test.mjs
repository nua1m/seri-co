import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openStore, validate } from '../server/enquiries.mjs'
const valid = {
  id: crypto.randomUUID(),
  event: 'Wedding',
  city: ' Kuala Lumpur ',
  date: '',
  guests: '210',
  inspiration: 'garden',
  name: "D'Souza",
  email: 'demo@example.com',
  notes: '',
}
test('trims text and accepts an undecided date', () => {
  assert.deepEqual(validate(valid), { ...valid, city: 'Kuala Lumpur' })
})
test('rejects invalid dates and accepts a leap day', () => {
  for (const date of ['2000-01-01', '2099-02-29', '2098-11-31', '1/1/2099', '2098-00-31'])
    assert.equal(validate({ ...valid, date }), null)
  assert.ok(validate({ ...valid, date: '2096-02-29' }))
})
test('rejects extra fields, invalid identifiers, event types, counts and missing contact details', () => {
  for (const patch of [
    { id: 'abc' },
    { extra: 'x' },
    { name: ' ' },
    { city: '' },
    { notes: 'x'.repeat(701) },
    { email: 'no@domain' },
    { event: 'other' },
    { inspiration: 'invalid' },
    ...['0', '-1', '10001', '1.5', 1, null].map((guests) => ({ guests })),
  ])
    assert.equal(validate({ ...valid, ...patch }), null)
})
test('a retry returns success and a conflicting reuse leaves the original untouched', (t) => {
  const store = openStore(':memory:')
  t.after(() => store.close())
  assert.equal(store.save(valid), 201)
  assert.equal(store.save(valid), 200)
  assert.equal(store.save({ ...valid, guests: '10' }), 409)
  assert.equal(store.save(valid), 200)
})
