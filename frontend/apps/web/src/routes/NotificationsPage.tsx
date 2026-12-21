import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { MemberNavigation } from '../components/MemberNavigation'
import {
  listNotificationPreferences,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  updateNotificationPreference,
  type NotificationItem,
} from '../lib/notification-api'
import { emailDeliveryEnabled } from '../lib/feature-availability'
import './NotificationsPage.css'

function destination(item: NotificationItem): '/app/profile' | '/app/bookings' {
  return item.actionPath === '/app/bookings' ? '/app/bookings' : '/app/profile'
}

export function NotificationsPage() {
  const client = useQueryClient()
  const query = useInfiniteQuery({
    queryKey: ['notifications', 'history'],
    initialPageParam: '',
    queryFn: ({ pageParam }) => listNotifications(20, pageParam),
    getNextPageParam: (last) => last.nextCursor,
    retry: false,
  })
  const refresh = () => client.invalidateQueries({ queryKey: ['notifications'] })
  const mark = useMutation({ mutationFn: markNotificationRead, onSuccess: refresh })
  const markAll = useMutation({ mutationFn: markAllNotificationsRead, onSuccess: refresh })
  const preferences = useQuery({
    queryKey: ['notification-preferences'],
    queryFn: listNotificationPreferences,
    retry: false,
    enabled: emailDeliveryEnabled,
  })
  const updatePreference = useMutation({
    mutationFn: ({ category, enabled }: { category: string; enabled: boolean }) =>
      updateNotificationPreference(category, enabled),
    onSuccess: () => client.invalidateQueries({ queryKey: ['notification-preferences'] }),
  })
  const items = query.data?.pages.flatMap((page) => page.items) ?? []
  const unread = query.data?.pages[0]?.unreadCount ?? 0

  return (
    <main className="notifications-page">
      <MemberNavigation active="notifications" />
      <section className="notifications-shell frame workspace">
        <header className="page-heading">
          <div>
            <h1>Updates</h1>
            <p>Your account and booking notifications.</p>
          </div>
          {unread > 0 && (
            <button type="button" disabled={markAll.isPending} onClick={() => markAll.mutate()}>
              Mark all as read
            </button>
          )}
        </header>
        {query.isPending && (
          <p className="notifications-status" role="status">
            Loading your notifications…
          </p>
        )}
        {query.isError && (
          <div className="notifications-empty">
            <h2>Updates are unavailable</h2>
            <p>We couldn’t load your notifications.</p>
            <button className="button secondary" onClick={() => void query.refetch()}>
              Try again
            </button>
          </div>
        )}
        {(mark.isError || markAll.isError || updatePreference.isError) && (
          <p role="alert">Your change couldn’t be saved. Try again.</p>
        )}
        {emailDeliveryEnabled && !query.isError && (
          <details>
            <summary>Email preferences</summary>
            <section className="notification-preferences" aria-labelledby="notification-preferences-title">
              <div>
                <p>EMAIL PREFERENCES</p>
                <h2 id="notification-preferences-title">Choose your delivery preferences</h2>
                <span>
                  In-app notifications remain available. Security verification and password-recovery messages
                  are never controlled here.
                </span>
              </div>
              {preferences.isPending && <p role="status">Loading email preferences…</p>}
              {preferences.isError && (
                <p role="alert">
                  Email preferences could not be loaded. Your existing delivery settings were not changed.
                </p>
              )}
              <div className="notification-preference-list">
                {preferences.data?.map((preference) => (
                  <label key={preference.category}>
                    <span>
                      <strong>
                        {preference.category === 'BOOKING' ? 'Booking updates' : 'Account updates'}
                      </strong>
                      <small>
                        {preference.category === 'BOOKING'
                          ? 'Reservation and event booking updates'
                          : 'Account and profile updates'}
                      </small>
                    </span>
                    <input
                      type="checkbox"
                      checked={preference.allowed}
                      disabled={updatePreference.isPending}
                      onChange={(event) =>
                        updatePreference.mutate({
                          category: preference.category,
                          enabled: event.target.checked,
                        })
                      }
                    />
                    <b aria-hidden="true">{preference.allowed ? 'Enabled' : 'Disabled'}</b>
                  </label>
                ))}
              </div>
            </section>
          </details>
        )}
        {!query.isPending && !query.isError && items.length === 0 && (
          <div className="notifications-empty">
            <h2>You are all caught up</h2>
            <p>New account and booking updates will appear here.</p>
            <Link className="button" to="/events">
              Explore events
            </Link>
          </div>
        )}
        <div className="notifications-list">
          {items.map((item) => (
            <article className={item.readAt ? '' : 'is-unread'} key={item.notificationId}>
              <span className="notifications-marker" aria-hidden="true" />
              <div>
                <div className="notifications-meta">
                  <span>{item.category === 'BOOKING' ? 'Booking update' : 'Account update'}</span>
                  <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString('en-LK')}</time>
                </div>
                <h2>{item.title}</h2>
                <p>{item.message}</p>
                <div className="notifications-actions">
                  <Link
                    to={destination(item)}
                    onClick={() => {
                      if (!item.readAt) mark.mutate(item.notificationId)
                    }}
                  >
                    {item.actionPath === '/app/bookings' ? 'View my bookings' : 'View profile'}{' '}
                    <span aria-hidden="true">→</span>
                  </Link>
                  {!item.readAt && (
                    <button
                      type="button"
                      disabled={mark.isPending}
                      onClick={() => mark.mutate(item.notificationId)}
                    >
                      Mark as read
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
        {query.hasNextPage && (
          <button
            className="notifications-load"
            type="button"
            disabled={query.isFetchingNextPage}
            onClick={() => query.fetchNextPage()}
          >
            {query.isFetchingNextPage ? 'Loading…' : 'Load older notifications'}
          </button>
        )}
      </section>
    </main>
  )
}
