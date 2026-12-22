import assert from 'node:assert/strict'
import test from 'node:test'
import { publicLimits } from '../server/public-demo.mjs'

test('public demo enforces the proxy header, per-address window and daily cap', () => {
  const limits = publicLimits(':memory:')
  try {
    assert.equal(limits.allow(undefined), false)
    assert.equal(limits.allow('a, b'), false)
    for (let i = 0; i < 18; i++) assert.equal(limits.allow('192.0.2.1', 1), true)
    assert.equal(limits.allow('192.0.2.1', 2), false)
    assert.equal(limits.allow('192.0.2.2', 2), true)
    assert.equal(limits.allow('192.0.2.1', 60001), true)
    for (let i = 0; i < 150; i++) assert.equal(limits.takeCall(), true)
    assert.equal(limits.takeCall(), false)
  } finally {
    limits.close()
  }
})
