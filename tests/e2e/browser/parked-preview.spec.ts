import { test, expect } from '@playwright/test'
import { resolve } from 'node:path'

// Serve the built bundle through intercepted routes only. No live API or
// production cookies are involved, even though the host selects the catalog.
for (const origin of ['https://match-mate-dating-web.vercel.app', 'https://dnv6vo8dv7ehr.cloudfront.net']) {
  test(`${origin} deep links stay read-only when AWS is parked`, async ({ page }) => {
    const requests: string[] = []
    await page.route('**/*', async route => {
      const url = new URL(route.request().url())
      if (url.origin !== origin) return route.abort()
      if (url.pathname === '/graphql') {
        requests.push(route.request().postData() ?? '')
        return route.fulfill({ status: 403, body: 'Unavailable' })
      }
      const file = url.pathname.includes('.') ? url.pathname : '/index.html'
      return route.fulfill({ path: resolve('frontend/apps/web/dist', '.' + file) })
    })
    await page.setViewportSize({ width: 360, height: 740 })
    await page.goto(origin)
    await expect(page.getByRole('heading', { name: /Less swiping/i })).toBeVisible()
    await expect(page.locator('.home-scene')).toHaveJSProperty('complete', true)
    await page.getByRole('button', { name: 'Next slide' }).click()
    await expect(page.getByText('A new connection.')).toBeVisible()
    await expect(page.locator('.event-experience-card')).toHaveCount(3)
    await page.getByRole('link', { name: 'Explore events', exact: true }).click()
    await expect(page.locator('.event-experience-card')).toHaveCount(6)
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true)
    await page.getByRole('searchbox').fill('Coffee')
    await expect(page.locator('.event-experience-card')).toHaveCount(1)
    await page.getByRole('link', { name: /View details for Coffee/ }).click()
    await expect(page.getByRole('heading', { name: 'Coffee & Conversation' })).toBeVisible()
    await expect(page.getByText(/Reservations are paused/)).toBeVisible()
    await expect(page.getByText('Log in to reserve')).toHaveCount(0)
    await page.goto(origin + '/events')
    await page.getByRole('link', { name: /Sample profiles/ }).click()
    await expect(page.locator('.community-card')).toHaveCount(20)
    for (const path of ['/login', '/register']) {
      await page.goto(origin + path)
      await expect(page.getByRole('status')).toContainText('paused')
      await expect(page.locator('form input').first()).toBeDisabled()
      await expect(page.locator('form button[type=submit]')).toBeDisabled()
    }
    expect(requests.length).toBeGreaterThan(0)
    expect(requests.every(body => body.includes('query Events'))).toBe(true)
  })
}
