import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createBooking, initiatePayment, listBookings, type Booking } from '../lib/booking-api'
import { getEvent, type PublicEvent } from '../lib/event-api'
import { isFreeVenue } from '../lib/venue-price'
import { BookingsPage } from './BookingsPage'
import { EventDetailPage } from './EventDetailPage'

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
  useParams: () => ({ eventId: 'event-1' }),
}))
vi.mock('../components/MemberNavigation', () => ({
  MemberNavigation: () => null,
  PublicNavigation: () => null,
  useViewer: () => ({ data: 'member', isPending: false }),
}))
vi.mock('../lib/event-api', () => ({ getEvent: vi.fn(), eventImageUrl: () => undefined }))
vi.mock('../lib/booking-api', () => ({
  listBookings: vi.fn(), createBooking: vi.fn(), initiatePayment: vi.fn(), cancelBooking: vi.fn(),
  findResumableBooking: vi.fn(), submitCheckout: vi.fn(), getPayment: vi.fn(),
}))

const notice = 'Practice booking only. No real meetup or payment.'
const event: PublicEvent = {
  eventId: 'event-1', name: 'Morning coffee', description: notice + '\n\nMeet over coffee.',
  broadLocation: 'Colombo', timeZone: 'Asia/Colombo', price: '0.00', currency: 'LKR',
  paymentOptions: 'AT_VENUE', configuredCapacity: 20, status: 'REGISTRATION_OPEN',
  registrationOpensAt: '2027-01-01T00:00:00Z', registrationClosesAt: '2027-01-08T00:00:00Z',
  startsAt: '2027-01-09T05:00:00Z', endsAt: '2027-01-09T07:00:00Z',
  imageVersion: 0, matchingRulesetVersion: 'prototype-v1', version: 1,
}
const booking: Booking = {
  bookingId: 'booking-1', eventId: event.eventId, state: 'CONFIRMED', paymentMethod: 'AT_VENUE',
  amount: '0.00', currency: 'LKR', policyVersion: 1, version: 1, createdAt: event.registrationOpensAt,
  expiresAt: event.registrationClosesAt,
}

function show(view: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}>{view}</QueryClientProvider>)
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getEvent).mockResolvedValue(event)
  vi.mocked(listBookings).mockResolvedValue({ items: [] })
  vi.mocked(createBooking).mockResolvedValue(booking)
})

describe('Free venue reservations', () => {
  it('shows the event notice before the button and uses the ordinary booking mutation', async () => {
    show(<EventDetailPage />)
    const reserve = await screen.findByRole('button', { name: 'Reserve a free seat' })
    expect(screen.getByText(notice).compareDocumentPosition(reserve) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByText('Meet over coffee.')).toBeInTheDocument()
    fireEvent.click(reserve)
    expect(await screen.findByRole('status')).toHaveTextContent('Seat confirmed. No payment required.')
    expect(createBooking).toHaveBeenCalledWith('event-1', expect.any(String), 'AT_VENUE')
    expect(initiatePayment).not.toHaveBeenCalled()
    expect(screen.queryByText(/pay at the entrance/i)).not.toBeInTheDocument()
  })

  it('uses the reservation amount when revisiting a seat and listing bookings', async () => {
    vi.mocked(getEvent).mockResolvedValue({ ...event, price: '1500.00', description: 'Coffee' })
    vi.mocked(listBookings).mockResolvedValue({ items: [booking] })
    const view = show(<EventDetailPage />)
    expect(await screen.findByText(/Seat confirmed\. No payment required/)).toHaveAttribute('role', 'status')
    expect(screen.queryByRole('button', { name: /Reserve/ })).not.toBeInTheDocument()
    view.unmount()
    show(<BookingsPage />)
    expect(await screen.findByText('No payment required')).toBeInTheDocument()
    expect(screen.queryByText('Payment due at venue')).not.toBeInTheDocument()
  })

  it('preserves paid venue prices and never infers free admission from missing data or online checkout', () => {
    for (const amount of ['0', '0.0', '0.00']) expect(isFreeVenue('AT_VENUE', amount)).toBe(true)
    for (const amount of [undefined, '', '0.01', '2500.00']) expect(isFreeVenue('AT_VENUE', amount)).toBe(false)
    expect(isFreeVenue('ONLINE', '0.00')).toBe(false)
  })
})
