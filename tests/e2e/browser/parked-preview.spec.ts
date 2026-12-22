import { test, expect } from '@playwright/test'
import { resolve } from 'node:path'

// Serve the built bundle through intercepted routes only. No live API or
// production cookies are involved, even though the host selects Vercel mode.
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
      const file = url.pathname === '/events' ? '/index.html' : url.pathname
      return route.fulfill({ path: resolve('frontend/apps/web/dist', '.' + file) })
    })
    await page.setViewportSize({ width: 360, height: 740 })
    await page.goto(origin + '/events')
    await expect(page.getByText(/read-only preview/i)).toBeVisible()
    await expect(page.getByRole('article')).toHaveCount(26)
    await expect(page.getByRole('button')).toHaveCount(1)
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true)
    await page.getByRole('button', {name: 'Retry connection'}).click()
    await expect(page.getByText('Coffee & Conversation')).toBeVisible()
    expect(requests).toHaveLength(2)
    expect(requests.every(body => body.includes('query Events'))).toBe(true)
  })
}
