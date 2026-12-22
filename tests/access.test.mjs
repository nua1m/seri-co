import test from 'node:test'
import assert from 'node:assert/strict'
import { selectModel } from '../tools/model-access.mjs'

function setup(t) {
  const saved = { ...process.env }
  delete process.env.SERI_OPENAI_MODEL
  process.env.OPENAI_API_KEY = 'test-only'
  t.after(() => {
    for (const name of ['OPENAI_API_KEY', 'SERI_OPENAI_MODEL']) {
      if (saved[name] === undefined) delete process.env[name]
      else process.env[name] = saved[name]
    }
  })
}
const models = (...ids) => Response.json({ data: ids.map((id) => ({ id })) })
const reply = () =>
  Response.json({
    status: 'completed',
    output: [
      {
        type: 'message',
        content: [
          {
            type: 'output_text',
            text: '{"action":"answer","language":"en","sources":["hours"],"reply":"We open at 10 am.","context":""}',
          },
        ],
      },
    ],
  })

test('selects a compatible listed model when the old one is missing', async (t) => {
  setup(t)
  const result = await selectModel(async (url, opts) => {
    if (url.endsWith('/models')) return models('random-model', 'gpt-5.4-mini')
    assert.equal(JSON.parse(opts.body).model, 'gpt-5.4-mini')
    return reply()
  })
  assert.equal(result, 'gpt-5.4-mini')
  assert.equal(process.env.SERI_OPENAI_MODEL, result)
})
test('a scoped key can skip listing and recover from a model 404', async (t) => {
  setup(t)
  let tries = 0
  const result = await selectModel(async (url) => {
    if (url.endsWith('/models')) return new Response(null, { status: 403 })
    if (++tries === 1) return Response.json({ error: { code: 'model_not_found' } }, { status: 404 })
    return reply()
  })
  assert.equal(tries, 2)
  assert.equal(result, 'gpt-5.4-mini')
})
test('quota error stops immediately and provider text is discarded', async (t) => {
  setup(t)
  let tries = 0
  await assert.rejects(
    () =>
      selectModel(async (url) => {
        if (url.endsWith('/models')) return models('gpt-5-mini', 'gpt-5.4-mini')
        tries++
        return Response.json(
          { error: { code: 'insufficient_quota', message: 'private error detail' } },
          { status: 429 },
        )
      }),
    (e) =>
      e.status === 429 && e.apiCode === 'insufficient_quota' && !JSON.stringify(e).includes('private'),
  )
  assert.equal(tries, 1)
  assert.equal(process.env.SERI_OPENAI_MODEL, undefined)
})
