import { type Booking } from '../lib/booking-api'
import { getEvent } from '../lib/event-api'
import { eventDate } from '../components/EventCard'
import { Ticket } from 'lucide-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { MemberNavigation } from '../components/MemberNavigation'
import { cancelBooking, getPayment, listBookings } from '../lib/booking-api'
import './BookingsPage.css'
import { onlinePaymentsEnabled } from '../lib/feature-availability'
import { isFreeVenue } from '../lib/venue-price'

const labels = {
  PENDING_PAYMENT: 'Awaiting payment',
  CONFIRMED: 'Confirmed',
  EXPIRED: 'Hold expired',
  CANCELLED: 'Cancelled',
  PAYMENT_REVIEW: 'Manual review',
} as const

function PaymentStatus({ bookingId }: { bookingId: string }) {
  const query = useQuery({
    queryKey: ['payment', bookingId],
    queryFn: () => getPayment(bookingId),
    enabled: onlinePaymentsEnabled,
    retry: false,
    refetchInterval: (q) => (q.state.data?.state === 'PENDING' ? 5000 : false),
  })
  if (!onlinePaymentsEnabled) return <span>Online checkout coming soon</span>
  if (query.isPending) return <span>Checking payment…</span>
  if (query.isError) return <span>Payment status unavailable</span>
  return <span>Payment: {query.data.state.toLowerCase()}</span>
}

export function BookingsPage() {
  const client = useQueryClient()
  const query = useQuery({ queryKey: ['bookings'], queryFn: listBookings, refetchInterval: 10000 })
  const cancel = useMutation({
    mutationFn: (bookingId: string) => cancelBooking(bookingId),
    onSuccess: () => client.invalidateQueries({ queryKey: ['bookings'] }),
  })
  return (
    <main>
      <MemberNavigation active="bookings" />
      <section className="frame workspace">
        <div className="page-heading">
          <h1>My bookings</h1>
          <Link className="button secondary" to="/events">
            Explore events
          </Link>
        </div>
        {query.isPending && <p role="status">Loading your bookings…</p>}
        {query.isError && (
          <div role="alert" className="empty">
            We couldn’t load your bookings.
            <button className="button secondary" onClick={() => void query.refetch()}>
              Try again
            </button>
          </div>
        )}
        {cancel.isError && (
          <p role="alert">We couldn’t cancel that hold. Check the latest status and try again.</p>
        )}
        {query.data?.items.length === 0 && (
          <div className="empty">
            <Ticket />
            <h2>No bookings yet</h2>
            <p>When you reserve a seat, your event and payment details will appear here.</p>
          </div>
        )}
        <div className="booking-list">
          {query.data?.items.map((booking) => (
            <BookingCard
              key={booking.bookingId}
              booking={booking}
              pending={cancel.isPending}
              onCancel={() => cancel.mutate(booking.bookingId)}
            />
          ))}
        </div>
      </section>
    </main>
  )
}

function BookingCard({
  booking,
  pending,
  onCancel,
}: {
  booking: Booking
  pending: boolean
  onCancel: () => void
}) {
  const { eventId } = booking
  const free = isFreeVenue(booking.paymentMethod, booking.amount)
  const event = useQuery({
    queryKey: ['event', eventId],
    queryFn: () => getEvent(eventId),
    retry: false,
    staleTime: 60000,
  })
  return (
    <article>
      <div>
        <strong>{labels[booking.state]}</strong>
        <h2>{event.data?.name ?? (event.isPending ? 'Loading event…' : 'Event details unavailable')}</h2>
        {event.data && (
          <p>
            {eventDate(event.data.startsAt, event.data.timeZone)} · {event.data.broadLocation}
          </p>
        )}
        <details>
          <summary>Booking details</summary>
          <p>Reference {booking.bookingId}</p>
          <p>Event {eventId}</p>
          <p>Booked {new Date(booking.createdAt).toLocaleString('en-LK')}</p>
        </details>
      </div>
      <div className="booking-actions">
        <b>{free ? 'Free' : `${booking.currency} ${booking.amount}`}</b>
        {free ? (
          <span>No payment required</span>
        ) : booking.paymentMethod === 'AT_VENUE' ? (
          booking.venueCollectedAt ? (
            <span>Payment recorded at venue</span>
          ) : (
            booking.state === 'CONFIRMED' && <span>Payment due at venue</span>
          )
        ) : (
          <PaymentStatus bookingId={booking.bookingId} />
        )}
        {booking.checkedInAt && <span>Checked in</span>}
        <Link className="text-link" to="/events/$eventId" params={{ eventId }}>
          {booking.state === 'PENDING_PAYMENT' && onlinePaymentsEnabled ? 'Complete payment' : 'View event'} →
        </Link>
        {booking.state === 'PENDING_PAYMENT' && (
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              if (window.confirm('Release your seat hold?')) onCancel()
            }}
          >
            Cancel hold
          </button>
        )}
      </div>
    </article>
  )
}
