import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiAvailable, practiceEvents, practiceMode, selectCatalog } from './practice'
import { getEvent, listEvents } from './event-api'

describe('public practice preview', () => {
  afterEach(async () => {
    vi.unstubAllGlobals()
    await selectCatalog('localhost')
  })

  it('uses the same catalog on event cards and detail pages during an outage', async () => {
    const request = vi.fn().mockRejectedValue(new Error('offline'))
    vi.stubGlobal('fetch', request)
    await selectCatalog('dnv6vo8dv7ehr.cloudfront.net')
    expect(practiceMode).toBe(true)
    const { items } = await listEvents()
    expect(items).toHaveLength(6)
    expect(items.every(event => event.status !== 'REGISTRATION_OPEN')).toBe(true)
    expect(await getEvent(items[0].eventId)).toEqual(items[0])
    await expect(getEvent('unknown')).rejects.toThrow()
    expect(request).toHaveBeenCalledTimes(1)
    expect(practiceEvents(0).map(item => item.eventId)).toEqual(items.map(item => item.eventId))
  })

  it('does not substitute fixtures for an available but empty catalog', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ data: { events: { items: [] } } })))
    await selectCatalog('match-mate-dating-web.vercel.app')
    expect(practiceMode).toBe(false)
  })

  it('detects API outages without sending member credentials', async () => {
    const request = vi.fn()
      .mockRejectedValueOnce(new Error('connection timeout'))
      .mockResolvedValueOnce(new Response('<html>unavailable</html>'))
      .mockResolvedValueOnce(Response.json({errors: [{message: 'unavailable'}]}))
      .mockResolvedValueOnce(Response.json({data: {events: {items: []}}}))
    for (const result of [false, false, false, true]) {
      expect(await apiAvailable(request)).toBe(result)
    }
    expect(request).toHaveBeenCalledWith('/graphql', expect.objectContaining({credentials: 'omit'}))
  })
})
