import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { smoke } from './smoke.mjs'

const root = resolve('releases')
mkdirSync(root, { recursive: true })
const pointer = join(root, 'active.json')
const history = existsSync(pointer) ? JSON.parse(readFileSync(pointer, 'utf8')) : {}
const mode = process.argv[2]
function directory(id) {
  if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) throw Error('No eligible release available')
  return join(root, id)
}
if (mode === '--serve') {
  process.env.NODE_ENV = 'test'
  process.env.PORT = '4194'
  await import(pathToFileURL(join(directory(history.current), 'server/index.mjs')).href)
} else {
  const id =
    mode === '--rollback' ? history.previous : (process.env.GITHUB_SHA || 'local') + '-' + Date.now()
  const target = directory(id)
  if (mode !== '--rollback') {
    // Only runtime files. Never package local conversations, credentials or development dependencies.
    mkdirSync(target)
    for (const item of [
      'dist',
      'server',
      'src/studio.json',
      'src/faq.json',
      'design/DM-Sans-LICENSE.txt',
      'design/Cormorant-Garamond-LICENSE.txt',
    ]) {
      cpSync(item, join(target, item), { recursive: true })
    }
  }
  console.log(mode === '--rollback' ? 'Rolling back to' : 'Deploying to isolated test environment', id)
  await smoke(target)
  const manifest = { current: id, previous: history.current }
  const staging = pointer + '.tmp'
  writeFileSync(staging, JSON.stringify(manifest))
  renameSync(staging, pointer)
  console.log(
    'PASS  Active test release',
    id,
    '— smoke server stopped. Run npm run preview:test to reopen it.',
  )
}
