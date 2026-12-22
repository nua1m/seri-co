import { once } from 'node:events'
import { gptHome, gptReady, isStudio, localHome } from '../server/preview.mjs'
import { openBrowser } from './open-browser.mjs'

const preferGPT = !process.env.SERI_PROVIDER && (await gptReady())
if (preferGPT) {
  openBrowser(gptHome)
} else {
  if (!(await isStudio(localHome + 'offline'))) {
    process.env.PORT = '4178'
    const { server } = await import('../server/index.mjs')
    if (!server.listening) await once(server, 'listening')
  }
  console.log('Offline FAQ assistant. Use Start Seri OpenAI.cmd for conversational replies.')
  openBrowser(process.env.SERI_PROVIDER ? localHome + 'offline' : localHome)
}
