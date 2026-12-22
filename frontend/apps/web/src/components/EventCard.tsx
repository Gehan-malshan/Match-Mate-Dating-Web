import { ArrowUpRight, Clock3, MapPin } from 'lucide-react'
import { eventImageUrl, type PublicEvent } from '../lib/event-api'
import { isFreeVenue } from '../lib/venue-price'
import { practiceMode } from '../lib/practice'

export function soonest(events: PublicEvent[]) {
  return [...events].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
}

export function eventDate(
  value: string,
  timeZone: string,
  format: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' },
) {
  return new Intl.DateTimeFormat('en-LK', { ...format, timeZone }).format(new Date(value))
}

export function eventStatus(status: PublicEvent['status']) {
  if (practiceMode) return 'Sample event'
  return {
    REGISTRATION_OPEN: 'Registration open',
    PUBLISHED: 'Announced',
    REGISTRATION_CLOSED: 'Registration closed',
  }[status]
}

export function artwork(event: PublicEvent) {
  if (practiceMode) {
    const images = ['about-cafe', 'rooftop-event', 'event', 'hero', 'event-checkin', 'social-preview']
    const name = images[Number(event.eventId.slice(-1)) - 1]
    if (name) return '/images/matchmate-' + name + '.png'
  }
  const index = event.eventId.charCodeAt(event.eventId.length - 1) % 4
  const image = ['hero', 'rooftop-event', 'about-cafe', 'event'][index]
  return eventImageUrl(event) ?? '/images/matchmate-' + image + '.png'
}

export function EventCard({ event, heading: Heading = 'h3' }: { event: PublicEvent; heading?: 'h2' | 'h3' }) {
  const date = (format: Intl.DateTimeFormatOptions) => eventDate(event.startsAt, event.timeZone, format)
  return (
    <article className="event-experience-card">
      <div className="event-photo">
        <img src={artwork(event)} loading="lazy" alt="" />
        <time dateTime={event.startsAt} aria-label={date({ dateStyle: 'long' })}>
          <span>{date({ month: 'short' })}</span>
          {date({ day: '2-digit' })}
        </time>
      </div>
      <div className="card-info">
        <p className={'availability ' + event.status}>{eventStatus(event.status)}</p>
        <Heading>
          <a
            href={'/events/' + encodeURIComponent(event.eventId)}
            aria-label={'View details for ' + event.name}
          >
            {event.name}
            <ArrowUpRight aria-hidden="true" />
          </a>
        </Heading>
        <p>
          <Clock3 />
          {date({ weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
        </p>
        <p>
          <MapPin />
          {event.broadLocation}
        </p>
        <strong>
          {isFreeVenue(event.paymentOptions, event.price) ? (
            'Free'
          ) : (
            <>{event.currency} {event.price} <small>/ person</small></>
          )}
        </strong>
      </div>
    </article>
  )
}
