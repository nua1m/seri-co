// Run via npm run sales:password. No password is accepted in process arguments.
import { randomBytes, scryptSync } from 'node:crypto'
import { mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const folder = join(process.cwd(), '.data')
let password = ''
process.stdin.setEncoding('utf8')
for await (const chunk of process.stdin) password += chunk
password = password.replace(/[\r\n]+$/, '')
if (password.length < 12 || password.length > 128 || password.trim() !== password) {
  console.error('Use 12 to 128 characters without leading or trailing spaces.')
  process.exitCode = 1
} else {
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(password, salt, 64, { N: 32768, maxmem: 64 * 1024 * 1024 }).toString('hex')
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  const path = join(folder, 'sales-auth.json')
  const temp = path + '.' + randomBytes(8).toString('hex')
  writeFileSync(temp, JSON.stringify({ salt, hash }), { mode: 0o600, flag: 'wx' })
  renameSync(temp, path)
  console.log('Saved the local password verifier.')
}
