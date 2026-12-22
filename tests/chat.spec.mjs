import { test, expect } from '@playwright/test'
test('lost response after a committed handoff is recovered when the chat reopens', async ({ page }) => {
  await page.goto('/')
  await page.click('#ask-seri')
  await page.route(
    '**/api/chat',
    async (route) => {
      const confirmed = await route.fetch()
      expect(confirmed.status()).toBe(201)
      await route.abort()
    },
    { times: 1 },
  )
  await page.fill('#message', 'I need a custom quote')
  await page.press('#message', 'Enter')
  await expect(page.locator('#chat-notice')).toContainText('couldn’t confirm')
  await page.reload()
  await page.click('#ask-seri')
  await expect(page.locator('#chat-status')).toContainText('planning team')
  await expect(page.locator('#transcript .lead')).toHaveCount(1)
  await expect(page.locator('#transcript .bot')).toHaveCount(1)
})
test('customer chat, ownership after refresh and new conversation', async ({ page }) => {
  await page.goto('/')
  await page.click('#ask-seri')
  await expect(page.locator('#concierge')).not.toContainText(
    /failure|simulation|sales desk|replay|lead chat/i,
  )
  await page.getByRole('button', { name: 'Are you open on Saturdays?' }).click()
  await expect(page.locator('#transcript')).toContainText('10 am to 6 pm')
  await page.fill('#message', 'Can you book me for Saturday?')
  await page.press('#message', 'Enter')
  await expect(page.locator('#chat-status')).toContainText('planning team')
  await page.reload()
  await page.click('#ask-seri')
  await expect(page.locator('#chat-status')).toContainText('planning team')
  await page.fill('#message', 'What are your fees?')
  await page.press('#message', 'Enter')
  await expect(page.locator('#message')).toBeEnabled()
  await expect(page.locator('#transcript .lead')).toHaveCount(3)
  await expect(page.locator('#transcript .bot')).toHaveCount(2)
  await page.click('#new-thread')
  await expect(page.locator('#transcript .lead')).toHaveCount(0)
})
test('mobile Malay chat and safe transcript text', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('/')
  await page.click('#ask-seri')
  await page.getByRole('button', { name: 'Bahasa Melayu' }).click()
  await page.getByRole('button', { name: 'Sabtu buka tak?' }).click()
  await expect(page.locator('#transcript')).toContainText('10 pagi')
  await page.fill('#message', 'Saya nak tempah <b>majlis</b>')
  await page.press('#message', 'Enter')
  await expect(page.locator('#chat-status')).toContainText('planning team')
  await expect(page.locator('#transcript')).toContainText('<b>majlis</b>')
  await expect(page.locator('#transcript b')).toHaveCount(0)
})
test('duplicate HTTP requests racing create one recorded outcome', async ({ request, baseURL }) => {
  const data = {
    thread: crypto.randomUUID(),
    id: crypto.randomUUID(),
    text: 'Please give me a quote',
    simulateFailure: false,
  }
  const post = () => request.post('/api/chat', { data, headers: { origin: baseURL } })
  const responses = await Promise.all([post(), post(), post()])
  expect(responses.map((r) => r.status()).sort()).toEqual([200, 200, 201])
  for (const r of responses) expect((await r.json()).events.length).toBe(1)
  expect(
    (await request.post('/api/chat', { data, headers: { origin: 'https://example.org' } })).status(),
  ).toBe(403)
})
