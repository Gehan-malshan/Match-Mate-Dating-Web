import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { EventsView } from '../../../admin/src/views/EventsView'
import { transitionEvent, type ManagedEvent } from '../../../admin/src/lib/api'

vi.mock('../../../admin/src/lib/api', () => ({
  listArchivedEvents: vi.fn(),
  transitionEvent: vi.fn(),
}))

const event: ManagedEvent = {
  eventId: 'scheduled',
  name: 'Evening gathering',
  status: 'PUBLISHED',
  registrationOpensAt: '2026-12-23T03:30:00Z',
  registrationClosesAt: '2027-01-20T13:30:00Z',
  startsAt: '2027-01-21T13:30:00Z',
  endsAt: '2027-01-21T16:30:00Z',
  timeZone: 'Asia/Colombo',
  organizerId: 'admin',
  venueName: 'Test venue',
  broadLocation: 'Colombo',
  configuredCapacity: 40,
  currency: 'LKR',
  price: '3500.00',
  paymentOptions: 'AT_VENUE',
  imageVersion: 0,
  version: 2,
  capacityPolicyVersion: 1,
  matchingRulesetVersion: 'prototype-v1',
  description: '',
}

function renderManager(events = [event]) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <EventsView
        account={{ id: 'admin', roles: ['admin'] }}
        events={events}
        loading={false}
        error={false}
        onViewRegistrations={() => {}}
      />
    </QueryClientProvider>,
  )
}

function advanceTime(milliseconds: number) {
  act(() => {
    vi.advanceTimersByTime(milliseconds)
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(Date.parse(event.registrationOpensAt) - 1000)
})

afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
})

it('shows venue time and enables the control at opening without sending a command', () => {
  renderManager()
  const open = screen.getByRole('button', { name: 'Open registration' })
  expect(open).toHaveAccessibleDescription(/Dec 23, 2026, 9:00 AM \(Asia\/Colombo\)/)
  advanceTime(999)
  expect(open).toBeDisabled()
  fireEvent.click(open)
  advanceTime(1)
  expect(open).toBeEnabled()
  expect(open).toHaveAccessibleDescription(/Bookings close Jan 20, 2027, 7:00 PM/)
  expect(transitionEvent).not.toHaveBeenCalled()
})

it('disables the action at the exact closing time, including windows longer than 25 days', () => {
  vi.setSystemTime(Date.parse(event.registrationOpensAt))
  renderManager()
  const open = screen.getByRole('button', { name: 'Open registration' })
  const duration = Date.parse(event.registrationClosesAt) - Date.parse(event.registrationOpensAt)
  advanceTime(duration - 1)
  expect(open).toBeEnabled()
  advanceTime(1)
  expect(open).toBeDisabled()
  expect(open).toHaveAccessibleDescription(/registration window ended Jan 20, 2027, 7:00 PM/)
})

it('rechecks independent schedules when returning to a sleeping tab', () => {
  renderManager([event, { ...event, eventId: 'later', registrationOpensAt: '2027-01-05T10:00:00Z' }])
  const [first, second] = screen.getAllByRole('button', { name: 'Open registration' })
  vi.setSystemTime(new Date('2026-12-30T00:00:00Z'))
  fireEvent(document, new Event('visibilitychange'))
  expect(first).toBeEnabled()
  expect(second).toBeDisabled()
  vi.setSystemTime(Date.parse(event.registrationClosesAt))
  fireEvent(window, new Event('focus'))
  expect(first).toBeDisabled()
  expect(second).toBeDisabled()
})
