import { chromium } from '@playwright/test'
import { startTestServer } from '../tests/start-server.mjs'
import { mkdirSync } from 'node:fs'
const stop = await startTestServer(4186)
try {
  const browser = await chromium.launch({ channel: 'chrome' })
  mkdirSync('../tmp/review', { recursive: true })
  try {
    for (const [width, height] of [
      [1440, 900],
      [390, 844],
      [1280, 720],
      [768, 1024],
    ]) {
      const page = await browser.newPage({ viewport: { width, height } })
      page.on('pageerror', console.error)
      page.on('console', (m) => {
        if (m.type() === 'error') console.error(m.text())
      })
      await page.goto('http://127.0.0.1:4186/')
      await page.evaluate(() => document.fonts.ready)
      const shot = async (name, fullPage = false) =>
        page.screenshot({
          path: '../tmp/review/' + width + name + '.jpg',
          quality: 88,
          fullPage,
          animations: 'disabled',
        })
      await shot('hero')
      if (width === 1440 || width === 390) {
        await page.click('#ask-seri')
        await shot('chat')
        await page.click('#suggestions button:nth-child(2)')
        await page.waitForSelector('#transcript .lead')
        await page.fill('#message', 'Can you book me for Saturday?')
        await page.press('#message', 'Enter')
        await page.waitForFunction(() =>
          document.querySelector('#chat-status').textContent.includes('planning team'),
        )
        await shot('handoff')
        await page.click('#concierge [data-close]')
        await page.evaluate(() => document.querySelectorAll('img').forEach((i) => (i.loading = 'eager')))
        await page.waitForTimeout(300)
        await shot('full', true)
        await page.locator('header [data-plan]').click()
        await shot('plan')
        for (const key of ['event', 'inspiration', 'date']) {
          await page.click('#' + key + '-trigger')
          if (key === 'date') await page.click('.calendar-heading button:last-child')
          await shot(key)
          await page.keyboard.press('Escape')
        }
      }
      await page.close()
    }
  } finally {
    await browser.close()
  }
} finally {
  stop()
}
