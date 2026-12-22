import { readFileSync } from 'node:fs'

export const gptHome = 'http://127.0.0.1:4179/'
export const localHome = 'http://127.0.0.1:4178/'

export async function isStudio(url, transport = fetch) {
  try {
    const response = await transport(url, { redirect: 'error', signal: AbortSignal.timeout(900) })
    if (!response.ok || !response.headers.get('content-type')?.startsWith('text/html')) return false
    const html = await response.text()
    return html.includes('Seri &amp; Co.') && html.includes('id="ask-seri"')
  } catch {
    return false
  }
}

// The last successful connection can outlive its terminal. Verify the page too.
// Only a new page navigation can switch origins. Never forward a message or thread.
export async function gptReady(
  readStatus = () =>
    JSON.parse(readFileSync(new URL('../.data/openai-status.json', import.meta.url), 'utf8')),
  transport = fetch,
) {
  try {
    const status = readStatus()
    return status.stage === 'connected' && !!status.model && (await isStudio(gptHome, transport))
  } catch {
    return false
  }
}
