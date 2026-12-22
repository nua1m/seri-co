import { selectModel } from './model-access.mjs'

try {
  await selectModel()
} catch {
  process.exitCode = 1
}
