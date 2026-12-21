import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BookingPurchasePanel } from '../components/BookingPurchasePanel'
import { createBooking, initiatePayment } from '../lib/booking-api'
import { RegisterPage } from './RegisterPage'

vi.mock('@tanstack/react-router', () => ({ Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a> }))
vi.mock('../lib/feature-availability', () => ({ registrationEnabled: false, onlinePaymentsEnabled: false, emailDeliveryEnabled: false }))
vi.mock('../lib/booking-api', () => ({
  listBookings: vi.fn().mockResolvedValue({ items: [] }),
  findResumableBooking: vi.fn(),
  createBooking: vi.fn().mockResolvedValue({ bookingId: 'venue-1', state: 'CONFIRMED', paymentMethod: 'AT_VENUE', amount: '2500.00', currency: 'LKR' }),
  initiatePayment: vi.fn(),
  submitCheckout: vi.fn(),
}))

afterEach(() => vi.clearAllMocks())

function renderPurchase(paymentOptions: 'ONLINE' | 'BOTH') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><BookingPurchasePanel eventId="event-1" isOpen paymentOptions={paymentOptions} /></QueryClientProvider>)
}

describe('temporarily unavailable flows', () => {
  it('explains email and Google signup without collecting registration data', () => {
    render(<RegisterPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Register with email' }))
    expect(screen.getByRole('status')).toHaveTextContent('Email registration will be available in a future release.')
    fireEvent.click(screen.getByRole('button', { name: 'Sign up with Google' }))
    expect(screen.getByRole('status')).toHaveTextContent('Google registration will be available in a future release.')
    expect(screen.queryByRole('textbox', { name: 'Email address' })).not.toBeInTheDocument()
  })

  it('explains online checkout without creating a hold or payment', async () => {
    renderPurchase('ONLINE')
    fireEvent.click(await screen.findByRole('button', { name: /Continue to online checkout/ }))
    expect(screen.getByRole('status')).toHaveTextContent('Online checkout will be available in a future release.')
    expect(createBooking).not.toHaveBeenCalled()
    expect(initiatePayment).not.toHaveBeenCalled()
  })

  it('still allows a venue reservation for an event with both choices', async () => {
    renderPurchase('BOTH')
    fireEvent.click(await screen.findByRole('button', { name: /Reserve now · pay at venue/ }))
    await waitFor(() => expect(createBooking).toHaveBeenCalledWith('event-1', expect.any(String), 'AT_VENUE'))
    expect(initiatePayment).not.toHaveBeenCalled()
  })
})
