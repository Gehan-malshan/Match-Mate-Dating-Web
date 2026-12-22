import { useInfiniteQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { CalendarDays, Search } from 'lucide-react'
import { PublicNavigation, useViewer } from '../components/MemberNavigation'
import { EventCard, soonest } from '../components/EventCard'
import { listEvents } from '../lib/event-api'
import { practiceMode } from '../lib/practice'
import './EventsPage.css'

export function EventsPage() {
  const viewer = useViewer()
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState(false)
  const query = useInfiniteQuery({
    queryKey: ['events', 'catalogue'],
    initialPageParam: '',
    queryFn: ({ pageParam }) => listEvents(pageParam),
    getNextPageParam: (page) => page.nextCursor || undefined,
  })
  const events = soonest(query.data?.pages.flatMap((page) => page.items) ?? [])
  const results = events.filter(
    (event) =>
      (!open || event.status === 'REGISTRATION_OPEN') &&
      (event.name + ' ' + event.broadLocation).toLowerCase().includes(search.trim().toLowerCase()),
  )
  return (
    <>
      <PublicNavigation viewer={viewer.data} />
      <main className="workspace frame">
        <div className="page-heading">
          <div>
            <h1>Explore events</h1>
            <p>{practiceMode ? 'These sample events are fictional. Reservations are paused.' : 'Find a gathering and check when you can reserve a seat.'}</p>
          </div>
        </div>
        <div className="filters">
          <label>
            <Search aria-hidden="true" />
            <input
              type="search"
              aria-label="Search loaded events by name or area"
              value={search}
              placeholder="Search by event or area"
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          {practiceMode ? <a className="text-link" href="/sample-community">Sample profiles →</a> :
          <button type="button" aria-pressed={open} onClick={() => setOpen(!open)}>
            Registration open {open ? '✓' : ''}
          </button>}
          <span role="status">
            {!query.isPending && !query.isError && results.length + ' of ' + events.length + ' loaded'}
          </span>
        </div>
        {query.isPending && <p role="status">Loading events…</p>}
        {query.isError && (
          <div role="alert" className="empty">
            Couldn’t load events.
            <button
              className="button secondary"
              onClick={() => void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch())}
            >
              Try again
            </button>
          </div>
        )}
        {query.isSuccess && !results.length && (
          <div className="empty">
            <CalendarDays />
            {events.length ? (
              <>
                <h2>No matches in the events shown</h2>
                <button
                  className="text-link"
                  onClick={() => {
                    setOpen(false)
                    setSearch('')
                  }}
                >
                  Clear filters
                </button>
              </>
            ) : (
              <>
                <h2>No upcoming events yet</h2>
                <p>Check back for new dates.</p>
              </>
            )}
          </div>
        )}
        <div className="public-grid">
          {results.map((event) => (
            <EventCard heading="h2" key={event.eventId} event={event} />
          ))}
        </div>
        {query.hasNextPage && !query.isFetchNextPageError && (
          <button
            className="button secondary load-events"
            disabled={query.isFetching}
            onClick={() => void query.fetchNextPage()}
          >
            {query.isFetching ? 'Loading…' : 'Load more events'}
          </button>
        )}
      </main>
    </>
  )
}
