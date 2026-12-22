import { events } from '../practice.json'
import type { PublicEvent } from './event-api'

// Select a public data source once before mounting the router. No mock sessions.
export let practiceMode = false

export async function selectCatalog(hostname: string) {
  const hosted = ['match-mate-dating-web.vercel.app', 'dnv6vo8dv7ehr.cloudfront.net'].includes(hostname)
  practiceMode = hosted && !(await apiAvailable())
}

export async function apiAvailable(request = fetch) {
  try {
    const response = await request('/graphql', {
      method: 'POST',
      credentials: 'omit',
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'query Events { events(limit:1) { items { eventId } } }' }),
    })
    return response.ok && Array.isArray((await response.json()).data?.events?.items)
  } catch {
    return false
  }
}

export function practiceEvents(now = Date.now()): PublicEvent[] {
  const hour = 3600000
  const day = 24 * hour
  const today = Math.floor((now + 5.5 * hour) / day) * day
  return events.map(({ name, city, capacity, days, description }, index) => {
    const start = today + days * day + [5, 13, 5, 12, 10, 13][index] * hour
    return {
      eventId: 'fbac0002-0000-4000-8000-' + String(index + 1).padStart(12, '0'),
      name,
      description,
      broadLocation: city,
      configuredCapacity: capacity,
      timeZone: 'Asia/Colombo',
      startsAt: new Date(start).toISOString(),
      endsAt: new Date(start + 2 * hour).toISOString(),
      registrationOpensAt: new Date(today - day).toISOString(),
      registrationClosesAt: new Date(start - day).toISOString(),
      price: '0.00',
      currency: 'LKR',
      paymentOptions: 'AT_VENUE',
      imageVersion: 0,
      matchingRulesetVersion: 'practice-v1',
      status: 'PUBLISHED',
      version: 1,
    }
  })
}
