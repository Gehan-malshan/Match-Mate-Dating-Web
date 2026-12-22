import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from '@tanstack/react-router'
import { ArrowLeft, CalendarDays, MapPin } from 'lucide-react'
import { BookingPurchasePanel } from '../components/BookingPurchasePanel'
import { PublicNavigation, useViewer } from '../components/MemberNavigation'
import { artwork, eventDate, eventStatus } from '../components/EventCard'
import { onlinePaymentsEnabled } from '../lib/feature-availability'
import { getEvent } from '../lib/event-api'
import { practiceMode } from '../lib/practice'
import { isFreeVenue } from '../lib/venue-price'
import './EventDetailPage.css'

export function EventDetailPage() {
  const { eventId } = useParams({ from: '/events/$eventId' })
  const viewer = useViewer()
  const query = useQuery({ queryKey: ['event', eventId], queryFn: () => getEvent(eventId), retry: practiceMode ? false : undefined })
  const event = query.data
  const free = event && isFreeVenue(event.paymentOptions, event.price)
  const notice = free ? event.description.match(/^([^\r\n]{1,140})\r?\n\r?\n(?=\S)/) : null
  return (
    <>
      <PublicNavigation viewer={viewer.data} />
      <main className="frame detail">
        <Link className="text-link" to="/events">
          <ArrowLeft /> All events
        </Link>
        {query.isPending && (
          <p className="event-detail-state" role="status">
            Loading event…
          </p>
        )}
        {query.isError && (
          <section className="event-detail-state" role="alert">
            <h1>Event unavailable</h1>
            <p>The listing may have changed.</p>
            <button className="button secondary" onClick={() => void query.refetch()}>
              Try again
            </button>
          </section>
        )}
        {event && (
          <div className="detail-columns">
            <section>
              <div className="event-detail-hero" style={{ backgroundImage: 'url("' + artwork(event) + '")' }} />
              <h1>{event.name}</h1>
              <p>
                <CalendarDays />
                {eventDate(event.startsAt, event.timeZone, { dateStyle: 'full', timeStyle: 'short' })} –{' '}
                {eventDate(event.endsAt, event.timeZone)} ({event.timeZone})
              </p>
              <p>
                <MapPin />
                {event.broadLocation}
              </p>
            </section>
            <aside className="event-detail-ticket">
              <span className={'availability ' + event.status}>{eventStatus(event.status)}</span>
              <h2>
                {free ? 'Free' : <>{event.currency} {event.price} <small>/ person</small></>}
              </h2>
              {practiceMode ? (
                <div className="purchase-flow">
                  <p className="reservation-notice">This is a fictional event. Reservations are paused.</p>
                  <Link className="button" to="/events">Explore other events</Link>
                </div>
              ) : <>
                <dl>
                  <div>
                    <dt>Registration opens</dt>
                    <dd>{eventDate(event.registrationOpensAt, event.timeZone)}</dd>
                  </div>
                  <div>
                    <dt>Closes</dt>
                    <dd>{eventDate(event.registrationClosesAt, event.timeZone)}</dd>
                  </div>
                </dl>
                {notice && <p className="reservation-notice">{notice[1]}</p>}
                {viewer.isPending ? (
                  <p role="status">Checking sign-in…</p>
                ) : viewer.data === 'admin' ? (
                  <Link className="text-link" to="/admin">
                    Manage events →
                  </Link>
                ) : viewer.data === 'member' ? (
                  <BookingPurchasePanel
                    key={eventId}
                    eventId={eventId}
                    isOpen={event.status === 'REGISTRATION_OPEN'}
                    paymentOptions={event.paymentOptions}
                    price={event.price}
                  />
                ) : (
                  event.status === 'REGISTRATION_OPEN' &&
                  (event.paymentOptions !== 'ONLINE' || onlinePaymentsEnabled) && (
                    <div className="purchase-flow">
                      <a className="button" href={'/login?event=' + encodeURIComponent(eventId)}>
                        Log in to reserve
                      </a>
                      <a className="text-link" href={'/register?event=' + encodeURIComponent(eventId)}>
                        Create an account
                      </a>
                    </div>
                  )
                )}
                <p className="event-detail-ticket-note">
                  {free
                    ? 'Reservations are confirmed immediately and cannot be cancelled.'
                    : event.paymentOptions === 'AT_VENUE'
                      ? 'Reserve online and pay at the entrance. Venue bookings cannot be cancelled.'
                      : event.paymentOptions === 'ONLINE'
                        ? onlinePaymentsEnabled
                          ? 'Online payment required.'
                          : 'Online checkout is temporarily unavailable.'
                        : 'Venue bookings cannot be cancelled. Pay at the entrance if you select this option.'}
                </p>
              </>}
            </aside>
            <section className="about-event">
              <h2>About this event</h2>
              <p>{notice ? event.description.slice(notice[0].length) : event.description}</p>
              {practiceMode ? <p>Group size · Up to {event.configuredCapacity} guests</p> : <>
                <h3>Before you go</h3>
                <p>
                  Up to {event.configuredCapacity} guests. Availability is checked when you reserve. Exact venues
                  and guest lists stay private.
                </p>
              </>}
            </section>
          </div>
        )}
      </main>
    </>
  )
}
