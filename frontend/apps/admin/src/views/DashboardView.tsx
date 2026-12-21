import type { AdminView } from '../components/AdminShell'
import type { ManagedEvent } from '../lib/api'

export function DashboardView({
  events,
  loading,
  error,
  onCreate,
  onNavigate,
}: {
  events: ManagedEvent[]
  loading: boolean
  error: boolean
  onCreate: () => void
  onNavigate: (view: AdminView) => void
}) {
  const active = events.filter((event) => event.status === 'REGISTRATION_OPEN').length
  const drafts = events.filter((event) => event.status === 'DRAFT').length
  const upcoming = [...events]
    .filter((event) => event.status !== 'CANCELLED' && new Date(event.startsAt).getTime() > Date.now())
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    .slice(0, 3)

  return (
    <section className="admin-view">
      <header className="view-heading dashboard-heading">
        <div>
          <h1>Overview</h1>
          <p>Review drafts, upcoming events and open registrations.</p>
        </div>
        <button className="primary-action" type="button" onClick={onCreate}>
          Create new event <span aria-hidden="true">＋</span>
        </button>
      </header>

      {error ? (
        <p role="alert">Events are unavailable. Open Event manager to try again.</p>
      ) : (
        <>
          <div className="metric-grid" aria-label="Event summary">
            <article>
              <span className="metric-icon" aria-hidden="true">
                ▣
              </span>
              <p>Total events</p>
              <strong>{loading ? '—' : events.length}</strong>
              <small>Including cancelled events</small>
            </article>
            <article>
              <span className="metric-icon" aria-hidden="true">
                ◉
              </span>
              <p>Registration open</p>
              <strong>{loading ? '—' : active}</strong>
              <small>Accepting bookings</small>
            </article>
            <article>
              <span className="metric-icon" aria-hidden="true">
                ✦
              </span>
              <p>Drafts awaiting review</p>
              <strong>{loading ? '—' : drafts}</strong>
              <small>Not visible to members</small>
            </article>
          </div>

          <div className="dashboard-columns">
            <section className="panel upcoming-panel">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">Event calendar</p>
                  <h2>Upcoming events</h2>
                </div>
                <button className="text-action" type="button" onClick={() => onNavigate('events')}>
                  View all →
                </button>
              </div>
              {loading && <p className="empty-state">Loading event operations…</p>}
              {!loading && upcoming.length === 0 && (
                <p className="empty-state">
                  No upcoming events. Create the first draft when the schedule is approved.
                </p>
              )}
              <div className="upcoming-list">
                {upcoming.map((event) => (
                  <article key={event.eventId}>
                    <time dateTime={event.startsAt}>
                      <strong>
                        {new Date(event.startsAt).toLocaleDateString('en-LK', {
                          timeZone: event.timeZone,
                          day: '2-digit',
                        })}
                      </strong>
                      <span>
                        {new Date(event.startsAt).toLocaleDateString('en-LK', {
                          timeZone: event.timeZone,
                          month: 'short',
                        })}
                      </span>
                    </time>
                    <div>
                      <h3>{event.name}</h3>
                      <p>
                        {event.broadLocation} ·{' '}
                        {new Date(event.startsAt).toLocaleTimeString('en-LK', {
                          timeZone: event.timeZone,
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    </div>
                    <span className={`status-badge status-${event.status.toLowerCase()}`}>
                      {event.status.replaceAll('_', ' ')}
                    </span>
                  </article>
                ))}
              </div>
            </section>

            <aside className="panel quick-actions">
              <h2>Event tools</h2>
              <button className="secondary-action" onClick={() => onNavigate('registrations')}>
                View registrations →
              </button>
              <p>Record venue payments and check guests in.</p>
              <button className="secondary-action" onClick={() => onNavigate('matchmaking')}>
                Open matchmaking →
              </button>
              <p>Review proposed pairs before publishing.</p>
            </aside>
          </div>
        </>
      )}
    </section>
  )
}
