import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'

// Start Node directly so teardown closes the server on Windows as well as Unix.
export async function startTestServer(port, cwd = process.cwd()) {
  const app = spawn(process.execPath, ['server/index.mjs'], {
    cwd,
    env: { ...process.env, PORT: String(port), NODE_ENV: 'test' },
    stdio: ['ignore', 'pipe', 'inherit'],
    windowsHide: true,
  })
  const stop = () => {
    if (app.exitCode === null) app.kill()
  }
  process.once('exit', stop)
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Test server startup timed out')), 8000)
      app.once('error', reject)
      app.once('exit', () => {
        clearTimeout(timer)
        reject(new Error('Test server stopped before startup'))
      })
      createInterface({ input: app.stdout }).on('line', (line) => {
        if (line.endsWith('http://127.0.0.1:' + port)) {
          clearTimeout(timer)
          resolve()
        }
      })
    })
  } catch (error) {
    stop()
    throw error
  }
  return () => {
    process.off('exit', stop)
    stop()
  }
}
export default async function setup() {
  return startTestServer(4188)
}
