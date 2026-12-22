export async function requestReply({ input, instructions, schema }, transport = fetch) {
  const key = process.env.OPENAI_API_KEY
  if (!key) throw Error('OpenAI API key is missing')
  const model = process.env.SERI_OPENAI_MODEL || 'gpt-5-mini'
  const res = await transport('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
    signal: AbortSignal.timeout(40000),
    redirect: 'error',
    body: JSON.stringify({
      model,
      store: false,
      instructions,
      input,
      ...(model === 'gpt-4.1-mini' ? {} : { reasoning: { effort: 'low' } }),
      max_output_tokens: 1200,
      text: { format: { type: 'json_schema', name: 'studio_reply', strict: true, schema } },
    }),
  })
  if (!res.ok) {
    // Never log provider messages. They can contain parts of a key or submitted text.
    const detail = await res.json().catch(() => null)
    const safeCodes = [
      'model_not_found',
      'invalid_api_key',
      'insufficient_quota',
      'credit_balance_exhausted',
      'rate_limit_exceeded',
      'unsupported_parameter',
      'unsupported_value',
      'invalid_json_schema',
      'permission_denied',
      'organization_restricted',
      'invalid_request_error',
      'project_not_found',
      'organization_not_found',
      'insufficient_permissions',
      'model_not_available',
    ]
    const type = detail?.error?.code ?? detail?.error?.type
    throw Object.assign(Error('Model request failed'), {
      status: res.status,
      apiCode: safeCodes.includes(type) ? type : 'unspecified',
    })
  }

  const payload = await res.json()
  if (payload.status !== 'completed') throw Error('Incomplete response')
  const content = payload.output.find((item) => item.type === 'message')?.content
  if (!Array.isArray(content) || content.some((item) => item.type === 'refusal'))
    throw Error('Missing answer')
  return JSON.parse(content.find((item) => item.type === 'output_text')?.text)
}
