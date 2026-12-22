import { expect, test, type Browser } from '@playwright/test'
import path from 'node:path'

const adminEmail = process.env.MATCHMATE_E2E_ADMIN_EMAIL ?? 'admin@example.test'
const adminPassword = process.env.MATCHMATE_E2E_ADMIN_PASSWORD ?? 'MatchMateDev123!'

test.beforeAll(async ({ request }) => {
  for (const url of [
    'http://localhost:8080/health/live',
    'http://localhost:8082/health/ready',
    'http://localhost:8085/health/live',
  ]) {
    const response = await request.get(url)
    expect(response, `${url} must be ready; start the backend with docker compose up --build -d`).toBeOK()
  }
})

test('a member creates a username account and signs in without email', async ({ page }) => {
  const username = `member_${Date.now()}`
  const password = 'MatchMateBrowserTest123!'
  await page.goto('/register', { waitUntil: 'domcontentloaded' })
  await page.getByLabel('Nickname').fill('Browser Member')
  await page.getByLabel('Date of birth', { exact: true }).fill('1995-01-01')

  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password', { exact: true }).fill(password)

  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByRole('status')).toContainText('created')
  await page.getByRole('link', { name: 'Log in' }).click()
  await page.getByLabel('Username').fill(username)
  await page.locator('input[autocomplete="current-password"]').fill(password)
  await page.getByRole('button', { name: 'Log in' }).click()
  await expect(page).toHaveURL(/\/app\/profile$/)
  await page.getByLabel('Your introduction').fill('An unsaved introduction')
  await page.getByRole('button', { name: 'Matching preferences' }).click()
  await expect(page.getByLabel('Minimum age')).toBeVisible()
  await expect(page.locator('summary').filter({ hasText: 'Delete my account' })).not.toBeVisible()
  await page.getByRole('button', { name: 'Introduction' }).click()
  await expect(page.getByLabel('Your introduction')).toHaveValue('An unsaved introduction')
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('link', { name: 'Log in' })).toBeVisible()
})

test('administrator completes the event lifecycle and opens registrations', async ({ page, request }) => {
  // The full local stack shares a small Jenkins agent with Chromium. Keep
  // per-action assertions bounded while allowing the complete journey time.
  test.setTimeout(240_000)
  const eventName = `Browser Safety Review ${Date.now()}`

  await test.step('sign in and create a draft with an image', async () => {
    await page.goto('/login', { waitUntil: 'domcontentloaded' })
    await page.getByLabel('Username').fill(adminEmail)
    await page.locator('input[autocomplete="current-password"]').fill(adminPassword)
    await page.getByRole('button', { name: 'Log in' }).click()
    await expect(page).toHaveURL(/\/admin$/)

    await page.getByRole('button', { name: /Create new event/i }).click()
    await page.getByLabel('Event name').fill(eventName)
    await page
      .getByLabel('Public description')
      .fill('A browser-tested event using fictional data and the approved safety workflow.')
    await page.getByLabel(/Exact venue/).fill('Test venue — not a real address')
    await page
      .getByLabel(/Upload event photo/)
      .setInputFiles(path.resolve('frontend/apps/web/public/images/matchmate-event.png'))
    await expect(page.getByAltText('Preview of selected event artwork')).toBeVisible()
    let interruptUpload = true
    let creates = 0
    await page.route('**/graphql', async (route) => {
      const operation = route.request().postData() ?? ''
      if (operation.includes('mutation CreateEvent(')) creates++
      if (interruptUpload && operation.includes('mutation UploadEventImage(')) {
        interruptUpload = false
        await route.abort()
        return
      }
      await route.continue()
    })
    const save = page.getByRole('button', { name: 'Save private draft' })
    await save.click()
    await expect(page.getByRole('alert')).toContainText('the image upload failed')
    await save.click()

    const card = page.locator('article.event-card').filter({ hasText: eventName })
    await expect(card).toBeVisible()
    await expect(card).toContainText('DRAFT')
    await expect(card).toContainText('Attached')
    await expect(card).toHaveCount(1)
    expect(creates).toBe(1)
    await expect(page.locator('.event-catalog .operation-message')).toContainText('Publish on the event card')
  })

  await test.step('require rights, moderation, and safety approval before publication', async () => {
    const card = page.locator('article.event-card').filter({ hasText: eventName })
    await card.getByRole('button', { name: 'Publish' }).click()
    await expect(page.getByRole('heading', { name: `Approve ${eventName}` })).toBeVisible()
    await page.getByLabel(/owns or has documented permission/i).check()
    await page.getByLabel(/reviewed the image for minors/i).check()
    await page.getByLabel(/confirmed the venue contact/i).check()
    await page.getByRole('button', { name: 'Approve and publish' }).click()
    await expect(card).toContainText('PUBLISHED')
    const open = card.getByRole('button', { name: 'Open registration' })
    await expect(open).toBeDisabled()
    await expect(open).toHaveAccessibleDescription(/You can open registration from .*Asia\/Colombo/)
    await expect(card.locator('.registration-window time')).toHaveAttribute('datetime', /T/)
  })

  await test.step('show the published event and attached image in member discovery', async () => {
    await page.goto('/events')
    const publicCard = page.locator('article.event-experience-card').filter({ hasText: eventName })
    await expect(publicCard).toBeVisible()
    const detailLink = publicCard.getByRole('link', { name: /View details/i })
    const href = await detailLink.getAttribute('href')
    expect(href).toBeTruthy()
    const eventId = new URL(href!, 'http://127.0.0.1:5173').pathname.split('/').at(-1)
    const media = await request.get(`http://127.0.0.1:8080/media/events/${eventId}`)
    expect(media).toBeOK()
    expect(media.headers()['content-type']).toContain('image/jpeg')
    await detailLink.click()
    await expect(page.locator('.event-detail-hero')).toHaveCSS('background-image', /media\/events/)
    await page.goto('/admin')
    await page.getByRole('button', { name: 'Event manager' }).click()
  })

  await test.step('cancel, recoverably delete, and restore the event', async () => {
    const card = page.locator('article.event-card').filter({ hasText: eventName })
    page.once('dialog', (dialog) => dialog.accept())
    await card.getByRole('button', { name: 'Cancel' }).click()
    await expect(card).toContainText('CANCELLED')

    page.once('dialog', (dialog) => dialog.accept())
    await card.getByRole('button', { name: 'Delete' }).click()
    await expect(card).toHaveCount(0)

    await page.getByRole('button', { name: 'Show deleted' }).click()
    const deletedCard = page.locator('article.event-card').filter({ hasText: eventName })
    await expect(deletedCard).toBeVisible()
    page.once('dialog', (dialog) => dialog.accept())
    await deletedCard.getByRole('button', { name: 'Restore' }).click()
    await expect(deletedCard).toHaveCount(0)

    await page.getByRole('button', { name: 'Show active' }).click()
    await expect(page.locator('article.event-card').filter({ hasText: eventName })).toBeVisible()
  })

  await test.step('open the event-scoped registration view', async () => {
    const card = page.locator('article.event-card').filter({ hasText: eventName })
    await card.getByRole('button', { name: 'View registrations' }).click()
    await expect(page.getByRole('heading', { name: 'Event registrations' })).toBeVisible()
    await expect(page.getByRole('heading', { name: eventName })).toBeVisible()
    await expect(page.locator('#registration-event-filter')).toHaveValue(/.+/)
    await expect(page.getByText('No bookings have been created for this selection yet.')).toBeVisible()
  })
})

test('member reserves a venue seat and staff records collection before check-in', async ({ browser }) => {
  await reserveVenueSeat(browser, false)
})

test('a free reservation shows its notice before booking and confirms without payment', async ({ browser }) => {
  await reserveVenueSeat(browser, true)
})

async function reserveVenueSeat(browser: Browser, free: boolean) {
  test.setTimeout(240_000)
  const eventName = `Venue Journey ${Date.now()}`
  const username = `venue_${Date.now()}`
  const password = 'MatchMateBrowserTest123!'
  const adminContext = await browser.newContext()
  const memberContext = await browser.newContext()
  try {
    const admin = await adminContext.newPage()
    await admin.goto('/login')
    await admin.getByLabel('Username').fill(adminEmail)
    await admin.locator('input[autocomplete="current-password"]').fill(adminPassword)
    await admin.getByRole('button', { name: 'Log in' }).click()
    await expect(admin).toHaveURL(/\/admin$/)
    await admin.getByRole('button', { name: 'Event manager' }).click()
    await admin.getByRole('button', { name: /Create new event/i }).click()
    await admin.getByLabel('Event name').fill(eventName)
    const notice = 'Practice booking only. No real meetup or payment.'
    const description = 'Fictional venue booking journey for browser testing.'
    await admin.getByLabel('Public description').fill(free ? notice + '\n\n' + description : description)
    if (free) await admin.getByLabel('Ticket price').fill('0.00')
    await admin.getByLabel(/Exact venue/).fill('Test venue — not a real address')
    await admin.getByLabel('Registration opens').fill('2020-01-01T09:00')
    await admin.getByLabel('How members pay').selectOption('AT_VENUE')
    await admin.getByRole('button', { name: 'Save private draft' }).click()
    const card = admin.locator('article.event-card').filter({ hasText: eventName })
    await expect(card).toContainText('DRAFT')
    await card.getByRole('button', { name: 'Publish' }).click()
    await admin.getByLabel(/owns or has documented permission/i).check()
    await admin.getByLabel(/reviewed the image for minors/i).check()
    await admin.getByLabel(/confirmed the venue contact/i).check()
    await admin.getByRole('button', { name: 'Approve and publish' }).click()
    await expect(card).toContainText('PUBLISHED')
    const open = card.getByRole('button', { name: 'Open registration' })
    await expect(open).toBeEnabled()
    await expect(open).toHaveAccessibleDescription(/You can open registration now/)
    await open.click()
    await expect(card).toContainText('REGISTRATION OPEN')

    const member = await memberContext.newPage()
    await member.setViewportSize({ width: 390, height: 844 })
    await member.goto('/events')
    await member.getByRole('searchbox').fill(eventName)
    await member.getByRole('link', { name: 'View details for ' + eventName }).click()
    await expect(member.getByRole('button', { name: /Reserve now/ })).toHaveCount(0)
    await member.getByRole('link', { name: 'Create an account' }).click()
    await member.getByLabel('Nickname').fill('Venue Browser Member')
    await member.getByLabel('Date of birth', { exact: true }).fill('1995-01-01')

    await member.getByLabel('Username').fill(username)
    await member.getByLabel('Password', { exact: true }).fill(password)

    await member.getByRole('checkbox').check()
    await member.getByRole('button', { name: 'Create account' }).click()
    await expect(member.getByRole('status')).toContainText('created')
    await member.getByRole('link', { name: 'Log in' }).click()
    await member.getByLabel('Username').fill(username)
    await member.locator('input[autocomplete="current-password"]').fill(password)
    await member.getByRole('button', { name: 'Log in' }).click()
    await expect(member.getByRole('heading', { name: eventName })).toBeVisible()
    await expect(member.getByRole('navigation', { name: 'Member navigation' })).toBeVisible()
    if (free) await expect(member.locator('.event-detail-ticket').getByText(notice)).toBeVisible()
    await member.getByRole('button', { name: free ? 'Reserve a free seat' : /Reserve now.*pay at venue/i }).click()
    await expect(member.locator('.purchase-flow .purchase-message')).toContainText('Seat confirmed')
    await member.getByRole('link', { name: 'View my bookings' }).click()
    await expect(member.getByRole('heading', { name: eventName })).toBeVisible()
    if (free) {
      await expect(member.getByText('No payment required')).toBeVisible()
      await expect(member.getByText('Payment due at venue')).toHaveCount(0)
      await member.getByRole('link', { name: /View event/ }).click()
      await expect(member.getByText('Seat confirmed. No payment required.')).toBeVisible()
      await expect(member.getByRole('button', { name: 'Reserve a free seat' })).toHaveCount(0)
      return
    }
    await expect(member.getByText('Payment due at venue')).toBeVisible()

    await card.getByRole('button', { name: 'View registrations' }).click()
    const row = admin.locator('tr').filter({ hasText: username })
    await expect(row).toContainText('Due at venue')
    await expect(row).toContainText('Eligible')
    await expect(row.getByRole('button', { name: 'Check in' })).toHaveCount(0)
    await row.getByRole('button', { name: 'Record cash' }).click()
    await expect(row).toContainText('Collected (cash)')
    await row.getByRole('button', { name: 'Check in' }).click()
    await expect(row).not.toContainText('Pending')
    await expect(row).toContainText('CONFIRMED')
  } finally {
    await adminContext.close()
    await memberContext.close()
  }
}

test('guest navigation reflows and works by keyboard on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await page.goto('/')
  const button = page.getByRole('button', { name: 'Open navigation' })
  await button.focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await expect(
    page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Events' }),
  ).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(button).toBeFocused()
  for (const path of ['/', '/events', '/register', '/login']) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    if (path === '/' || path === '/events') {
      const header = page.locator('.top-bar')
      for (const name of ['Log in', 'Sign up']) {
        const action = header.getByRole('link', { name, exact: true })
        await expect(action).toBeVisible()
        const size = await action.boundingBox()
        expect(size?.width).toBeGreaterThanOrEqual(44)
        expect(size?.height).toBeGreaterThanOrEqual(44)
        expect(
          await action.evaluate((link) => {
            const text = document.createRange()
            text.selectNodeContents(link)
            return text.getClientRects().length
          }),
        ).toBe(1)
      }
    }
  }
})
