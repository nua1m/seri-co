import { generate } from '../server/chat/conversation.mjs'

// Only try known Responses models with strict JSON outputs. Never choose an arbitrary model from the account.
const candidates = [
  'gpt-5-mini',
  'gpt-5.4-mini',
  'gpt-6-luna',
  'gpt-5.4-nano',
  'gpt-5-nano',
  'gpt-6.1-terra',
  'gpt-4.1-mini',
]
export async function selectModel(transport = fetch, progress = () => {}) {
  const pinned = process.env.SERI_OPENAI_MODEL
  if (pinned && !candidates.includes(pinned))
    throw Object.assign(Error(), { apiCode: 'unsupported_model_setting' })
  const list = await transport('https://api.openai.com/v1/models', {
    headers: { Authorization: 'Bearer ' + process.env.OPENAI_API_KEY },
    signal: AbortSignal.timeout(15000),
    redirect: 'error',
  })
  let available
  if (list.ok) {
    const { data } = await list.json()
    if (!Array.isArray(data)) throw Object.assign(Error(), { apiCode: 'unexpected_model_list' })
    available = new Set(data.map((row) => row.id))
  } else {
    await list.body?.cancel()
    // A scoped key can write Responses even if it cannot read the model list.
    if (![403, 404].includes(list.status))
      throw Object.assign(Error(), { status: list.status, apiCode: 'model_list_failed' })
  }
  const choices = pinned
    ? [pinned]
    : available
      ? candidates.filter((id) => available.has(id))
      : candidates.slice(0, 3)
  if (!choices.length) throw Object.assign(Error(), { apiCode: 'no_compatible_model' })
  let last
  for (const model of choices.slice(0, 3)) {
    progress('checking-model', model)
    process.env.SERI_OPENAI_MODEL = model
    try {
      const result = await generate('What time does your studio open on Saturdays?', [], transport)
      if (
        result.action !== 'answer' ||
        !result.sources.includes('hours') ||
        !result.reply.includes('10')
      )
        throw Object.assign(Error(), { apiCode: 'unexpected_classification' })
      return model
    } catch (error) {
      if (pinned) process.env.SERI_OPENAI_MODEL = pinned
      else delete process.env.SERI_OPENAI_MODEL
      const missing =
        error.status === 404 && !['organization_not_found', 'project_not_found'].includes(error.apiCode)
      if (!missing && error.apiCode !== 'model_not_available') throw error
      last = error
    }
  }
  throw last
}
