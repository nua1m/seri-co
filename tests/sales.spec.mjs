import { test, expect } from '@playwright/test'
import { salesPassword } from './start-server.mjs'

async function enter(page) {
  await page.goto('/sales')
  await page.fill('#password', salesPassword)
  await page.click('#signin')
  await expect(page.locator('#live')).toHaveText('Live')
}
async function send(page, text) {
  await page.fill('#message', text)
  await page.press('#message', 'Enter')
  await expect(page.locator('#message')).toBeEnabled()
}
test('private studio, automatic transfer and live two-way planner messages survive a lost response', async ({
  browser,
  page,
  baseURL,
}) => {
  const visitor = await browser.newPage({ baseURL })
  const api = (action, origin = baseURL) =>
    page.request.post('/api/sales', { data: { action }, headers: { origin } })
  try {
    for (const action of ['list', 'take', 'reply']) expect((await api(action)).status()).toBe(401)
    await page.goto('/sales/')
    await page.fill('#password', 'incorrect')
    await page.click('#signin')
    await expect(page.locator('#error')).toContainText('Incorrect password')
    await enter(page)
    expect((await api('list', 'https://example.org')).status()).toBe(403)
    await visitor.goto('/')
    await visitor.click('#ask-seri')
    await send(visitor, 'Nak cakap dengan planner pasal 350 tetamu')
    await page.click('[data-filter=waiting]')
    await page.fill('#search', '350 tetamu')
    await page.click('.row')
    await expect(page.locator('#guest')).toHaveText(/^Guest [0-9]{3,}$/)
    await expect(page.locator('#notes')).not.toBeVisible()
    await page.click('#details')
    await expect(page.locator('#reason')).toBeVisible()
    await expect(page.locator('#plan')).toContainText('350')
    await expect(page.locator('#reason')).toContainText('Requested a person')
    await page.keyboard.press('Escape')
    await expect(page.locator('#details')).toBeFocused()
    await expect(page.locator('#messages')).toContainText('350 tetamu')
    await page.fill('#reply', 'Boleh, saya Nisa. Dah ada tarikh pilihan? <b>KL</b>')
    await page.route('**/api/sales', async (route) => {
      if (route.request().postDataJSON().action !== 'reply') return route.continue()
      const response = await route.fetch()
      await route.abort()
      expect(response.status()).toBe(201)
    })
    await page.press('#reply', 'Enter')
    await expect(page.locator('#warning')).toContainText('Reply delivered.')
    await page.unroute('**/api/sales')
    await expect(page.locator('#send')).toBeDisabled()
    await expect(visitor.locator('#transcript')).toContainText('saya Nisa')
    await expect(visitor.locator('#transcript b')).toHaveCount(0)
    await expect(page.locator('.you')).toHaveCount(1)
    await expect(page.locator('#list')).toContainText('No matching')
    await page.fill('#search', '')
    await page.fill('#reply', 'Unsent draft')
    await send(visitor, 'Bulan Jun, weekend if possible.')
    await expect(page.locator('#messages')).toContainText('Bulan Jun')
    await expect(page.locator('#reply')).toHaveValue('Unsent draft')
    await expect(visitor.locator('.bubble.bot')).toHaveCount(2)
    const cookies = await page.context().cookies()
    expect(cookies.find((c) => c.name === 'seri_sales')).toMatchObject({
      httpOnly: true,
      sameSite: 'Strict',
      path: '/api/sales',
    })
    await page.setViewportSize({ width: 1024, height: 480 })
    await expect
      .poll(() => page.locator('#messages').evaluate((box) => box.scrollTop))
      .toBeGreaterThan(72)
    await page.locator('#messages').evaluate((box) => {
      box.scrollTop = 0
    })
    await expect(page.locator('#latest')).toBeVisible()
    await send(visitor, 'Actually 120 guests in Penang, budget RM42,000.')
    await expect(page.locator('#latest')).toHaveText('New messages')
    await page.click('#latest')
    await expect(page.locator('#latest')).toBeHidden()
    await expect(page.locator('#messages .line').last()).toBeInViewport()
    await page.click('#details')
    await expect(page.locator('#plan')).toContainText('120')
    await expect(page.locator('#plan')).toContainText('Penang')
    await expect(page.locator('#plan')).toContainText('RM42,000')
    await expect(page.locator('#summary')).not.toContainText('350')
    await page.click('#dismiss')
    await expect(page.locator('#reply')).toHaveValue('Unsent draft')
    await page.click('#logout')
    await expect(page.locator('#password')).toBeVisible()
    await page.context().addCookies(cookies)
    expect((await api('list')).status()).toBe(401)
  } finally {
    await visitor.close()
  }
})
test('phone inbox can take over an AI conversation before automatic transfer', async ({
  page,
  browser,
  baseURL,
}) => {
  const visitor = await browser.newPage({ baseURL })
  try {
    await page.setViewportSize({ width: 375, height: 745 })
    await enter(page)
    await visitor.goto('/')
    await visitor.click('#ask-seri')
    await send(visitor, 'Sabtu buka tak?')
    await page.click('[data-filter=assistant]')
    await page.locator('.row').filter({ hasText: 'Sabtu buka tak?' }).first().click()
    await page.click('#details')
    await expect(page.locator('#notes')).toBeVisible()
    await page.click('#dismiss')
    await expect(page.locator('#notes')).not.toBeVisible()
    await page.click('#take')
    await expect(visitor.locator('#chat-status')).toContainText('planning team')
    await expect(visitor.locator('#transcript')).toContainText('sertai')
    await send(visitor, 'What does planning cost?')
    await expect(page.locator('#messages')).toContainText('planning cost')
    await expect(visitor.locator('.bubble.bot')).toHaveCount(2)
    await page.fill('#reply', 'Hi! I can help with that.')
    await page.click('#send')
    await expect(visitor.locator('#transcript')).toContainText('I can help with that')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
    await page.click('#back')
    await page.click('[data-filter=replied]')
    await expect(page.locator('#list')).toContainText('I can help')
    await page.reload()
    await expect(page.locator('#studio')).toBeVisible()
  } finally {
    await visitor.close()
  }
})
