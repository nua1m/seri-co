import { openBrowser } from './open-browser.mjs'
import { gptHome } from '../server/preview.mjs'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { mkdirSync, writeFileSync } from 'node:fs'
import { selectModel } from './model-access.mjs'

const statusFile = new URL('../.data/openai-status.json', import.meta.url)
mkdirSync(new URL('.', statusFile), { recursive: true })
const port = 4179
let currentModel = null
let stage = 'checking-input'
function record(step, model = currentModel, error) {
  stage = step
  currentModel = model
  const code = Number.isInteger(error?.status) ? error.status : null
  const reason = error?.apiCode ?? (error?.name === 'TimeoutError' ? 'timeout' : null)
  writeFileSync(
    statusFile,
    JSON.stringify({ stage, code, reason, model, time: new Date().toISOString() }),
  )
  if (step === 'checking-model')
    console.log('Verifying ' + model + ' with a sample studio-hours question...')
}
const hints = {
  401: 'The project key was rejected. Check the organization and create a new project key if necessary.',
  403: 'Check that this API project can use Responses and that the key has permission to write responses.',
  404: 'Check model access in the API project and confirm the key belongs to the linked organization.',
  429: 'Check the project rate limits and available credits.',
  invalid_key_format: 'Paste only the complete secret key from the API keys page.',
  no_compatible_model: 'No supported text model was visible. Check the project model permissions.',
  unsupported_model_setting: 'Clear SERI_OPENAI_MODEL to enable automatic selection.',
  port_busy: 'Port 4179 is in use. Check http://127.0.0.1:4179/.',
  insufficient_quota: 'Check the credit grant on the organization owning this key.',
  credit_balance_exhausted: 'No API credits are available for this organization.',
  timeout: 'Connection timed out. Check network access to api.openai.com.',
}

async function start() {
  record('checking-input')
  const key = process.env.OPENAI_API_KEY?.trim()
  if (!key || !/^sk-[a-zA-Z0-9_-]{20,}$/.test(key))
    throw Object.assign(Error(), { apiCode: 'invalid_key_format' })
  process.env.PORT = String(port)
  process.env.SERI_PROVIDER = 'openai'
  process.env.NODE_ENV = 'production'
  process.env.SERI_DEV = '0'
  process.env.OPENAI_API_KEY = key

  // Close the temporary listener before starting any network request, including failed ones.
  const probe = createServer()
  try {
    probe.listen(port, '127.0.0.1')
    await once(probe, 'listening')
  } catch {
    throw Object.assign(Error(), { apiCode: 'port_busy' })
  } finally {
    if (probe.listening) await new Promise((resolve) => probe.close(resolve))
  }
  console.log('Checking which models your OpenAI project can use...')
  record('listing-models')
  const model = await selectModel(fetch, record)
  record('starting-server', model)
  const { server } = await import('../server/index.mjs')
  if (!server.listening) await once(server, 'listening')
  record('connected', model)
  console.log('Connected to OpenAI using ' + model + '. Keep this window open. Press Ctrl+C to stop.')
  openBrowser(gptHome)
}
try {
  await start()
} catch (error) {
  const reason = error.apiCode ?? (error.name === 'TimeoutError' ? 'timeout' : 'unverified')
  const code = Number.isInteger(error.status) ? error.status : null
  console.error('Setup stopped during ' + stage + (code ? ' (HTTP ' + code + ')' : '') + ' — ' + reason)
  record('failed-' + stage, currentModel, error)
  console.error(hints[reason] ?? hints[code] ?? 'Check the connection and project settings.')
  // Allow Windows to finish closing pending network handles normally.
  process.exitCode = 1
}
