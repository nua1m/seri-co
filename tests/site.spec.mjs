import { test, expect } from '@playwright/test'

test('custom choices, keyboard controls and jumping between years', async ({ page }) => {
  await page.goto('/')
  await page.click('header [data-plan]')
  await page.focus('#event-trigger')
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('option', { name: 'Wedding' })).toBeFocused()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await expect(page.locator('#event-trigger')).toHaveText('Corporate event')
  await expect(page.locator('#paper-event')).toHaveText('Corporate event')
  await page.click('#inspiration-trigger')
  await page.getByRole('option', { name: 'Vows at sundown' }).click()
  await expect(page.locator('#preview')).toHaveAttribute('data-mood', 'coast')
  await page.click('#date-trigger')
  await page.getByRole('button', { name: /Choose month and year/ }).click()
  await page.getByRole('button', { name: 'Next year' }).click()
  await page.locator('.month-grid button').nth(2).click()
  await expect(page.locator('.day-grid button:not(.adjacent)').first()).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page.locator('[name=date]')).toHaveValue(/-03-08$/)
  await expect(page.locator('#paper-date')).toContainText('March')
  await page.click('#date-trigger')
  await expect(page.locator('.day-grid [aria-pressed=true]')).toHaveText('8')
  await page.getByRole('button', { name: 'Clear date' }).click()
  await expect(page.locator('[name=date]')).toHaveValue('')
  await page.click('#event-trigger')
  await page.keyboard.press('Escape')
  await expect(page.locator('#event-picker')).toBeHidden()
  await expect(page.locator('#enquiry')).toBeVisible()
})

test('carousel wraps around with buttons and arrow keys', async ({ page }) => {
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  await page.goto('/')
  await page.getByLabel('Previous celebration').click()
  await expect(page.locator('#couple')).toHaveText('Leila & Adam')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('#current')).toHaveText('01')
  await page.getByLabel('Next celebration').click()
  await page.locator('#feature').click()
  await expect(page.locator('#story-title')).toHaveText('An evening in claret')
  await page.keyboard.press('Escape')
  await expect(page.locator('#story')).toBeHidden()
  expect(errors).toEqual([])
})

async function fillDetails(page) {
  await page.fill('[name=city]', 'Petaling Jaya')
  await page.fill('[name=guests]', '80')
  await page.click('#date-trigger')
  await page.getByRole('button', { name: 'Next month' }).click()
  await page.locator('.day-grid button:not(.adjacent)').nth(14).click()
  await expect(page.locator('[name=date]')).toHaveValue(/-15$/)
  await page.click('#continue')
  await page.fill('[name=name]', 'Aina')
  await page.fill('[name=email]', 'demo@example.com')
}

test('filter, plan a similar event, preview, edit, save and reset', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Weddings', exact: true }).click()
  await expect(page.locator('.project:visible')).toHaveCount(2)
  await page.getByRole('button', { name: 'Private events' }).click()
  await page.locator('.project:visible').click()
  await page.click('#inspire')
  await expect(page.locator('[name=event]')).toHaveValue('Private celebration')
  await expect(page.locator('[name=inspiration]')).toHaveValue('evening')
  await fillDetails(page)
  await expect(page.locator('#paper-name')).toHaveText('Aina')
  await expect(page.locator('#paper-place')).toHaveText('Petaling Jaya')
  await page.click('#back')
  await expect(page.locator('[name=guests]')).toHaveValue('80')
  await page.click('#continue')
  await page.click('[type=submit]')
  await expect(page.locator('#reference')).toHaveText(/^Reference SC-[0-9A-F]{8}$/)
  await page.click('#success [data-close]')
  await page.click('header [data-plan]')
  await expect(page.locator('[name=city]')).toHaveValue('')
})

test('mobile menu, client validation and network retry', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('/')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  await page.click('.hamburger')
  await page.click('#menu a[href="#faq"]')
  await expect(page.locator('#menu')).toBeHidden()
  await expect(page).toHaveURL(/#faq$/)
  await page.click('header [data-plan]')
  await page.fill('[name=city]', 'KL')
  await page.fill('[name=guests]', '50')
  await page.click('#date-trigger')
  await expect(page.getByRole('button', { name: 'Previous month' })).toBeDisabled()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.locator('#occasion')).toBeVisible()
  await fillDetails(page)
  let initial
  await page.route(
    '**/api/enquiries',
    (route) => {
      initial = route.request().postDataJSON()
      return route.abort()
    },
    { times: 1 },
  )
  await page.click('[type=submit]')
  await expect(page.locator('#problem')).toContainText('try again')
  const sent = page.waitForRequest('**/api/enquiries')
  await page.click('[type=submit]')
  expect((await sent).postDataJSON()).toEqual(initial)
  await expect(page.locator('#success')).toBeVisible()
})

test('server protects local data, validates inputs and deduplicates requests', async ({
  request,
  baseURL,
}) => {
  const res = await request.get('/')
  expect(res.headers()['content-security-policy']).toContain("frame-ancestors 'none'")
  for (const route of ['/.data/studio.sqlite3', '/src/studio.json', '/server/index.mjs'])
    expect((await request.get(route)).status()).toBe(404)
  const data = {
    id: crypto.randomUUID(),
    event: 'Wedding',
    city: 'KL',
    date: '',
    guests: '12',
    name: 'Demo',
    email: 'hello@example.com',
    notes: '',
    inspiration: '',
  }
  const post = (patch = {}, origin = baseURL) =>
    request.post('/api/enquiries', { headers: { origin }, data: { ...data, ...patch } })
  expect((await post({}, 'https://example.com')).status()).toBe(403)
  expect((await post({ notes: 'x'.repeat(8200) })).status()).toBe(413)
  expect((await post({ date: '2099-02-29' })).status()).toBe(422)
  const created = await post()
  expect(created.status()).toBe(201)
  expect(Object.keys(await created.json())).toEqual(['reference'])
  expect((await post()).status()).toBe(200)
  expect((await post({ name: 'Changed' })).status()).toBe(409)
})
