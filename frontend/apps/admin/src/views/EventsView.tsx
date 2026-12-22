import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AdminAccount,
  archiveEvent,
  createEvent,
  EventInput,
  EventPublicationApproval,
  listArchivedEvents,
  ManagedEvent,
  Problem,
  restoreEvent,
  transitionEvent,
  updateEvent,
  uploadEventImage,
} from '../lib/api'
import { prepareEventImage } from '../lib/event-image'

export function EventsView({
  startNew = false,
  account,
  events,
  loading,
  error,
  onViewRegistrations,
}: {
  startNew?: boolean
  account: AdminAccount
  events: ManagedEvent[]
  loading: boolean
  error: boolean
  onViewRegistrations: (eventId: string) => void
}) {
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState<ManagedEvent | 'new' | undefined>(startNew ? 'new' : undefined)
  const [showDeleted, setShowDeleted] = useState(false)
  const [message, setMessage] = useState('')
  const [reviewing, setReviewing] = useState<ManagedEvent>()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('')
  const [recent, setRecent] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const target = document.getElementById(
      editing ? 'event-editor-title' : reviewing ? 'publication-review-title' : 'event-manager-title',
    )
    target?.focus({ preventScroll: true })
    if (target && typeof target.scrollIntoView === 'function') window.scrollTo({ top: 0, behavior: 'instant' })
  }, [editing, reviewing])
  const deletedQuery = useQuery({
    queryKey: ['admin-archived-events'],
    queryFn: listArchivedEvents,
    enabled: showDeleted,
  })
  const visibleEvents = showDeleted ? (deletedQuery.data?.items ?? []) : events
  const now = useRegistrationClock(events)
  const filtered = visibleEvents
    .filter(
      (e) =>
        (!filter || e.status === filter) &&
        (e.name + ' ' + e.broadLocation).toLowerCase().includes(search.trim().toLowerCase()),
    )
    .sort((a, b) => Number(b.eventId === recent) - Number(a.eventId === recent))
  const visibleLoading = showDeleted ? deletedQuery.isPending : loading
  const visibleError = showDeleted ? deletedQuery.isError : error

  async function transition(
    event: ManagedEvent,
    action: 'publish' | 'open-registration' | 'close-registration' | 'cancel',
    approval?: EventPublicationApproval,
  ) {
    if (action === 'cancel') {
      if (!window.confirm(`Cancel “${event.name}”? This changes its public status.`)) return
    }
    setBusy(true)
    setMessage('Updating event…')
    try {
      await transitionEvent(event, action, approval)
      await queryClient.invalidateQueries({ queryKey: ['admin-events'] })
      setReviewing(undefined)
      setFilter('')
      if (!reviewing) window.scrollTo({ top: 0, behavior: 'instant' })
      setRecent(event.eventId)
      setMessage(
        {
          publish:
            'Published. Members can view this event. Use Open registration during the scheduled window to start taking bookings.',
          cancel: 'Event cancelled.',
          'open-registration': 'Registration is open. Members can reserve seats.',
          'close-registration': 'Registration closed.',
        }[action],
      )
    } catch (problem) {
      setMessage((problem as unknown as Problem).detail ?? 'The event could not be updated.')
    } finally {
      setBusy(false)
    }
  }

  async function setDeleted(event: ManagedEvent, restore: boolean) {
    if (
      !window.confirm(
        restore
          ? `Restore “${event.name}” to the active event list?`
          : `Delete “${event.name}” from the active event list? The event and its booking history will be retained and you can restore it later.`,
      )
    )
      return
    setBusy(true)
    setMessage(`${restore ? 'Restoring' : 'Deleting'} event…`)
    try {
      if (restore) await restoreEvent(event)
      else await archiveEvent(event)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-events'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-archived-events'] }),
      ])
      setMessage(
        restore ? 'Event restored.' : 'Event removed from the active list. Use Show deleted to restore it.',
      )
    } catch (problem) {
      setMessage(
        (problem as unknown as Problem).detail ?? `The event could not be ${restore ? 'restored' : 'deleted'}.`,
      )
    } finally {
      setBusy(false)
    }
  }

  if (editing)
    return (
      <section className="admin-view">
        <EventEditor
          account={account}
          event={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(undefined)}
          onSaved={(saved) => {
            setSearch('')
            setFilter('')
            setShowDeleted(false)
            setRecent(saved.eventId)
            setMessage(
              saved.imageVersion
                ? 'Draft saved with its photo attached. Use Publish on the event card to make both visible to members.'
                : 'Draft saved privately. Use Publish on the event card to make it visible to members.',
            )
          }}
        />
      </section>
    )
  if (reviewing)
    return (
      <section className="admin-view">
        <PublicationReview
          event={reviewing}
          busy={busy}
          onClose={() => {
            setReviewing(undefined)
            setMessage('')
          }}
          onApprove={(approval) => void transition(reviewing, 'publish', approval)}
        />
        {message && (
          <p className="operation-message" role="status">
            {message}
          </p>
        )}
      </section>
    )
  return (
    <section className="admin-view">
      <header className="view-heading">
        <div>
          <h1 id="event-manager-title" tabIndex={-1}>
            Event manager
          </h1>
          <p>Save a private draft, publish it after review, then open registration for bookings.</p>
        </div>
        <button
          className="primary-action"
          type="button"
          onClick={() => {
            setMessage('')
            setEditing('new')
          }}
        >
          Create new event <span aria-hidden="true">＋</span>
        </button>
      </header>
      <section className="panel event-catalog">
        <div className="panel-heading">
          <div>
            <h2>{showDeleted ? 'Deleted events' : 'Managed events'}</h2>
          </div>
          <button
            className="ghost-action"
            type="button"
            onClick={() => {
              setSearch('')
              setFilter('')
              setShowDeleted(!showDeleted)
              setMessage('')
            }}
          >
            {showDeleted ? 'Show active' : 'Show deleted'}
          </button>
        </div>
        <div className="event-filter">
          <input
            type="search"
            aria-label="Find managed events"
            placeholder="Search by name or area"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            aria-label="Filter by event status"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="">All statuses</option>
            {Array.from(new Set(visibleEvents.map((e) => e.status))).map((status) => (
              <option key={status} value={status}>
                {status.replaceAll('_', ' ').toLowerCase()}
              </option>
            ))}
          </select>
        </div>
        {!!visibleEvents.length && !filtered.length && (
          <p className="empty-state">
            No matching events.{' '}
            <button
              className="text-action"
              onClick={() => {
                setFilter('')
                setSearch('')
              }}
            >
              Clear filters
            </button>
          </p>
        )}
        {message && (
          <p className="operation-message" role="status">
            {message}
          </p>
        )}
        {visibleLoading && (
          <p className="empty-state" role="status">
            Loading events…
          </p>
        )}
        {visibleError && (
          <p className="empty-state is-error" role="alert">
            Couldn’t load events.{' '}
            <button
              className="text-action"
              onClick={() =>
                void queryClient.invalidateQueries({
                  queryKey: [showDeleted ? 'admin-archived-events' : 'admin-events'],
                })
              }
            >
              Try again
            </button>
          </p>
        )}
        {!visibleLoading && !visibleError && visibleEvents.length === 0 && (
          <p className="empty-state">
            {showDeleted
              ? 'No deleted events.'
              : 'No active events exist yet. Create an administrator-owned draft to begin.'}
          </p>
        )}
        <div className="event-grid">
          {filtered.map((event) => (
            <article className="event-card" key={event.eventId}>
              <div className="event-card-glow" aria-hidden="true" />
              <div className="event-card-top">
                <span className={`status-badge status-${event.status.toLowerCase()}`}>
                  {event.status.replaceAll('_', ' ')}
                </span>
                <small>v{event.version}</small>
              </div>
              <p className="event-date">{formatDate(event.startsAt, event.timeZone)}</p>
              <h3>{event.name}</h3>
              <p>{event.description || 'No public description has been added yet.'}</p>
              <dl>
                <div>
                  <dt>Location</dt>
                  <dd>{event.broadLocation}</dd>
                </div>
                <div>
                  <dt>Capacity</dt>
                  <dd>{event.configuredCapacity}</dd>
                </div>
                <div>
                  <dt>Ticket</dt>
                  <dd>
                    {event.currency} {event.price}
                  </dd>
                </div>
                <div>
                  <dt>Payment</dt>
                  <dd>{event.paymentOptions.replaceAll('_', ' ').toLowerCase()}</dd>
                </div>
                <div>
                  <dt>Image</dt>
                  <dd>{event.imageVersion ? 'Attached' : 'Default artwork'}</dd>
                </div>
              </dl>
              <fieldset className="card-actions" disabled={busy} aria-label="Event actions">
                {!showDeleted && event.status === 'PUBLISHED' && (
                  <RegistrationAction
                    event={event}
                    now={now}
                    onOpen={() => void transition(event, 'open-registration')}
                  />
                )}
                <button
                  className="ghost-action"
                  type="button"
                  onClick={() => onViewRegistrations(event.eventId)}
                >
                  View registrations
                </button>
                {showDeleted ? (
                  <button className="small-primary" type="button" onClick={() => void setDeleted(event, true)}>
                    Restore
                  </button>
                ) : (
                  <>
                    {event.status === 'DRAFT' && (
                      <>
                        <button className="ghost-action" type="button" onClick={() => setEditing(event)}>
                          Edit draft
                        </button>
                        <button
                          className="small-primary"
                          type="button"
                          onClick={() => {
                            setMessage('')
                            setReviewing(event)
                          }}
                        >
                          Publish
                        </button>
                      </>
                    )}
                    {event.status === 'REGISTRATION_OPEN' && (
                      <button
                        className="small-primary"
                        type="button"
                        onClick={() => void transition(event, 'close-registration')}
                      >
                        Close registration
                      </button>
                    )}
                    {event.status !== 'CANCELLED' && (
                      <button
                        className="danger-action"
                        type="button"
                        onClick={() => void transition(event, 'cancel')}
                      >
                        Cancel
                      </button>
                    )}
                    {(event.status === 'DRAFT' || event.status === 'CANCELLED') && (
                      <button
                        className="danger-action"
                        type="button"
                        onClick={() => void setDeleted(event, false)}
                      >
                        Delete
                      </button>
                    )}
                  </>
                )}
              </fieldset>
            </article>
          ))}
        </div>
      </section>
    </section>
  )
}

// One timer for the whole list. A sleeping tab can miss either boundary.
function useRegistrationClock(events: ManagedEvent[]) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const boundaries = events
      .filter((event) => event.status === 'PUBLISHED')
      .flatMap((event) => [Date.parse(event.registrationOpensAt), Date.parse(event.registrationClosesAt)])
    if (!boundaries.length) return

    let timer: number | undefined
    function refresh() {
      window.clearTimeout(timer)
      const time = Date.now()
      setNow(time)
      const next = Math.min(...boundaries.filter((boundary) => boundary > time))
      if (Number.isFinite(next)) {
        // Browsers overflow timeout delays above a signed 32-bit integer.
        timer = window.setTimeout(refresh, Math.min(next - time, 2_147_483_647))
      }
    }
    refresh()
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [events])
  return now
}

function RegistrationAction({
  event,
  now,
  onOpen,
}: {
  event: ManagedEvent
  now: number
  onOpen: () => void
}) {
  const opens = Date.parse(event.registrationOpensAt)
  const closes = Date.parse(event.registrationClosesAt)
  const valid = opens < closes
  const available = now >= opens && now < closes
  const hintId = 'registration-window-' + event.eventId
  const boundary = now < opens ? event.registrationOpensAt : event.registrationClosesAt
  return (
    <>
      <div className="registration-window" role="status" id={hintId}>
        {valid ? (
          <>
            {now < opens
              ? 'You can open registration from '
              : available
                ? 'You can open registration now. Bookings close '
                : 'The registration window ended '}
            <time dateTime={boundary}>{formatDate(boundary, event.timeZone)}</time> ({event.timeZone}).
          </>
        ) : (
          'Registration dates are unavailable. Refresh the page to check again.'
        )}
      </div>
      <button
        className="small-primary"
        type="button"
        aria-describedby={hintId}
        disabled={!available}
        onClick={onOpen}
      >
        Open registration
      </button>
    </>
  )
}

function PublicationReview({
  event,
  busy,
  onClose,
  onApprove,
}: {
  busy: boolean
  event: ManagedEvent
  onClose: () => void
  onApprove: (approval: EventPublicationApproval) => void
}) {
  return (
    <section className="panel event-editor" aria-labelledby="publication-review-title">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">Required publication review</p>
          <h2 tabIndex={-1} id="publication-review-title">
            Approve {event.name}
          </h2>
        </div>
        <button
          className="icon-button"
          type="button"
          disabled={busy}
          onClick={onClose}
          aria-label="Close publication review"
        >
          ×
        </button>
      </div>
      <form
        onSubmit={(formEvent) => {
          formEvent.preventDefault()
          onApprove({
            imageRightsConfirmed: true,
            imageModerationConfirmed: true,
            eventSafetyConfirmed: true,
            reviewVersion: 'event-publication-v1',
          })
        }}
      >
        <fieldset>
          <legend>Image rights and moderation</legend>
          <label className="publication-check">
            <input name="imageRightsConfirmed" type="checkbox" required /> I confirm MatchMate owns or has
            documented permission to publish the attached image, including consent from identifiable people.
          </label>
          <label className="publication-check">
            <input name="imageModerationConfirmed" type="checkbox" required /> I reviewed the image for minors,
            nudity, harassment, hate, illegal content, contact details, and exact private venue information.
          </label>
        </fieldset>
        <fieldset>
          <legend>Event safety plan</legend>
          <label className="publication-check">
            <input name="eventSafetyConfirmed" type="checkbox" required /> I confirmed the venue contact,
            trained check-in staff, incident lead, emergency escalation, attendee privacy, accessibility, and
            cancellation communication plan.
          </label>
        </fieldset>
        <p className="event-image-note">
          Your account ID, review time, and procedure version will be retained with the event publication
          record.
        </p>
        <div className="editor-footer">
          <p>Publishing makes this event visible. Registration opens separately.</p>
          <div>
            <button className="ghost-action" type="button" disabled={busy} onClick={onClose}>
              Back
            </button>
            <button className="primary-action" type="submit" disabled={busy}>
              Approve and publish
            </button>
          </div>
        </div>
      </form>
    </section>
  )
}

function EventEditor({
  account,
  event,
  onClose,
  onSaved,
}: {
  account: AdminAccount
  event?: ManagedEvent
  onClose: () => void
  onSaved: (saved: ManagedEvent) => void
}) {
  const queryClient = useQueryClient()
  const [message, setMessage] = useState('')
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [preview, setPreview] = useState('')
  useEffect(() => {
    if (!imageFile) {
      setPreview('')
      return
    }
    const url = URL.createObjectURL(imageFile)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [imageFile])
  const [source] = useState(() => event ?? initialEvent(account.id))
  const [draft, setDraft] = useState(event)
  const mutation = useMutation({
    mutationFn: async (input: EventInput) => {
      let encoded = ''
      if (imageFile) {
        try {
          encoded = await prepareEventImage(imageFile)
        } catch (error) {
          throw { detail: error instanceof Error ? error.message : 'Image could not be prepared.' }
        }
      }
      const saved = draft ? await updateEvent(draft.eventId, input, draft.version) : await createEvent(input)
      if (encoded) {
        setDraft(saved)
        try {
          return await uploadEventImage(saved.eventId, encoded)
        } catch {
          await queryClient.invalidateQueries({ queryKey: ['admin-events'] })
          throw {
            detail:
              'The draft was saved, but the image upload failed. Choose a photo and save again to retry this same draft.',
          }
        }
      }
      return saved
    },
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: ['admin-events'] })
      onSaved(saved)
      onClose()
    },
    onError: (problem) =>
      setMessage(
        formatProblem(problem as unknown as Problem) ||
          'Couldn’t save this draft. Check your connection and retry.',
      ),
  })

  return (
    <section className="panel event-editor" aria-labelledby="event-editor-title">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">{event ? 'Draft editor' : 'New administrator event'}</p>
          <h2 tabIndex={-1} id="event-editor-title">
            {event ? event.name : 'Create event'}
          </h2>
        </div>
        <button
          className="icon-button"
          type="button"
          disabled={mutation.isPending}
          onClick={onClose}
          aria-label="Close event editor"
        >
          ×
        </button>
      </div>
      <form
        onSubmit={(formEvent) => {
          formEvent.preventDefault()
          setMessage('')
          const data = new FormData(formEvent.currentTarget)
          mutation.mutate({
            organizerId: account.id,
            name: String(data.get('name')).trim(),
            description: String(data.get('description')).trim(),
            venueName: String(data.get('venueName')).trim(),
            broadLocation: String(data.get('broadLocation')).trim(),
            timeZone: String(data.get('timeZone')).trim(),
            startsAt: new Date(String(data.get('startsAt'))).toISOString(),
            endsAt: new Date(String(data.get('endsAt'))).toISOString(),
            registrationOpensAt: new Date(String(data.get('registrationOpensAt'))).toISOString(),
            registrationClosesAt: new Date(String(data.get('registrationClosesAt'))).toISOString(),
            price: String(data.get('price')).trim(),
            currency: String(data.get('currency')).trim().toUpperCase(),
            paymentOptions: String(data.get('paymentOptions')) as EventInput['paymentOptions'],
            configuredCapacity: Number(data.get('configuredCapacity')),
            matchingRulesetVersion: String(data.get('matchingRulesetVersion')).trim(),
          })
        }}
      >
        <fieldset>
          <legend>Event details</legend>
          <div className="field-grid">
            <label>
              Event name
              <input name="name" defaultValue={source.name} minLength={3} maxLength={120} required />
            </label>
            <label>
              Broad public location
              <input name="broadLocation" defaultValue={source.broadLocation} required />
            </label>
            <label className="wide">
              Public description
              <textarea name="description" defaultValue={source.description} maxLength={2000} />
            </label>
            <label>
              Exact venue <small>Admin only</small>
              <input name="venueName" defaultValue={source.venueName} />
            </label>
            <label>
              Venue time zone
              <input name="timeZone" defaultValue={source.timeZone} required />
            </label>
          </div>
        </fieldset>
        <fieldset>
          <legend>Event image</legend>
          <div className="field-grid">
            <label className="wide">
              Upload event photo <small>JPEG, PNG or WebP up to 15 MB. Saved with your draft.</small>
              <input
                name="eventImage"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(change) => setImageFile(change.currentTarget.files?.[0] ?? null)}
              />
            </label>
            <p className="event-image-note">
              Use only artwork you have permission to publish. Avoid identifiable members and private venue
              details.
            </p>
            {preview && (
              <img className="event-image-preview" src={preview} alt="Preview of selected event artwork" />
            )}
            {!preview && !!event?.imageVersion && (
              <p className="event-image-note">
                An image is attached. Choose a new file to replace it while this event is a draft.
              </p>
            )}
          </div>
        </fieldset>
        <fieldset>
          <legend>Schedule</legend>
          <p className="event-image-note">
            Enter times in your local time zone ({Intl.DateTimeFormat().resolvedOptions().timeZone}). The
            listing displays them in the venue time zone.
          </p>
          <div className="field-grid">
            <label>
              Starts
              <input name="startsAt" type="datetime-local" defaultValue={localDate(source.startsAt)} required />
            </label>
            <label>
              Ends
              <input name="endsAt" type="datetime-local" defaultValue={localDate(source.endsAt)} required />
            </label>
            <label>
              Registration opens
              <input
                name="registrationOpensAt"
                type="datetime-local"
                aria-describedby="registration-opening-help"
                defaultValue={localDate(source.registrationOpensAt)}
                required
              />
            </label>
            <label>
              Registration closes
              <input
                name="registrationClosesAt"
                type="datetime-local"
                defaultValue={localDate(source.registrationClosesAt)}
                required
              />
            </label>
          </div>
          <p className="event-image-note" id="registration-opening-help">
            At the opening time, select Open registration in Event manager to start taking bookings.
            These dates are locked after publication.
          </p>
        </fieldset>
        <fieldset>
          <legend>Capacity and matching</legend>
          <div className="field-grid three">
            <label>
              Ticket price
              <input
                name="price"
                inputMode="decimal"
                defaultValue={source.price}
                placeholder="3500.00"
                required
              />
            </label>
            <label>
              Currency
              <input name="currency" defaultValue={source.currency} minLength={3} maxLength={3} required />
            </label>
            <label>
              Capacity limit (not remaining seats)
              <input
                name="configuredCapacity"
                type="number"
                min={1}
                max={10000}
                defaultValue={source.configuredCapacity}
                required
              />
            </label>
            <label>
              How members pay
              <select name="paymentOptions" defaultValue={source.paymentOptions} required>
                <option value="AT_VENUE">At the venue</option>
                <option value="ONLINE" disabled={import.meta.env.VITE_ONLINE_PAYMENTS_ENABLED === 'false'}>
                  Online with PayHere (coming soon)
                </option>
                <option value="BOTH" disabled={import.meta.env.VITE_ONLINE_PAYMENTS_ENABLED === 'false'}>
                  Either option (coming soon)
                </option>
              </select>
            </label>
            <label className="wide">
              Matching ruleset
              <input name="matchingRulesetVersion" defaultValue={source.matchingRulesetVersion} required />
            </label>
          </div>
        </fieldset>
        <div className="editor-footer">
          <p>
            Saving stores a private draft and its selected photo. Members see them only after you use Publish
            and complete the safety review.
          </p>
          <div>
            <button className="ghost-action" type="button" disabled={mutation.isPending} onClick={onClose}>
              Cancel
            </button>
            <button className="primary-action" disabled={mutation.isPending}>
              {mutation.isPending ? 'Saving…' : 'Save private draft'}
            </button>
          </div>
        </div>
        {message && (
          <p className="operation-message is-error" role="alert">
            {message}
          </p>
        )}
      </form>
    </section>
  )
}

function initialEvent(organizerId: string): EventInput {
  const start = addDays(new Date(), 30, 19)
  const end = new Date(start.getTime() + 3 * 60 * 60 * 1000)
  const opens = addDays(new Date(), 1, 9)
  const closes = new Date(start.getTime() - 24 * 60 * 60 * 1000)
  return {
    organizerId,
    name: '',
    description: '',
    venueName: '',
    broadLocation: 'Colombo',
    timeZone: 'Asia/Colombo',
    startsAt: start.toISOString(),
    endsAt: end.toISOString(),
    registrationOpensAt: opens.toISOString(),
    registrationClosesAt: closes.toISOString(),
    price: '3500.00',
    currency: 'LKR',
    paymentOptions: 'AT_VENUE',
    configuredCapacity: 40,
    matchingRulesetVersion: 'prototype-v1',
  }
}

function addDays(date: Date, days: number, hour: number) {
  const value = new Date(date)
  value.setDate(value.getDate() + days)
  value.setHours(hour, 0, 0, 0)
  return value
}
function localDate(value: string) {
  const date = new Date(value)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}
function formatDate(value: string, timeZone: string) {
  return new Intl.DateTimeFormat('en-LK', { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(
    new Date(value),
  )
}
function formatProblem(problem: Problem) {
  const fields = Object.values(problem.fieldErrors ?? {})
  return fields.length ? `${problem.detail}: ${fields.join(', ')}` : problem.detail
}
