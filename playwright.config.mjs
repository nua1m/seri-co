import { defineConfig } from '@playwright/test'
const baseURL = 'http://127.0.0.1:4188'
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.mjs',
  workers: 1,
  use: { baseURL, channel: process.env.CI ? 'chromium' : 'chrome', reducedMotion: 'reduce' },
  globalSetup: './tests/start-server.mjs',
})
