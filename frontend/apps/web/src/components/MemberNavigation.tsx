import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { Bell, CalendarDays, CircleUserRound, Menu, Ticket, UsersRound, X } from 'lucide-react'
import { graphqlClient } from '../lib/account-api'
import { practiceMode } from '../lib/practice'
import { NotificationCenter } from './NotificationCenter'
import './MemberNavigation.css'

export function Brand({ footer = false }: { footer?: boolean }) {
  return (
    <a
      className="brand"
      href={footer ? '#top' : '/'}
      aria-label={footer ? 'MatchMate back to top' : 'MatchMate home'}
    >
      <img className="brand-mark" src="/brand/matchmate-logo-nav.png" alt="" width="44" height="44" />
      MatchMate
    </a>
  )
}

// Public pages need only a role to offer the right navigation. Route guards still verify access.
export function useViewer() {
  return useQuery({
    queryKey: ['viewer-role'],
    queryFn: async () => {
      if (practiceMode) return 'guest'
      const { me } = await graphqlClient.execute<{ me: { account: { roles: string[] } } }>(
        'query Viewer { me { account { roles } } }',
      )
      return me.account.roles.includes('admin') ? 'admin' : 'member'
    },
    staleTime: 30_000,
    retry: false,
  })
}

export function PublicNavigation({ home = false, viewer }: { home?: boolean; viewer?: string }) {
  const [open, setOpen] = useState(false)
  const toggle = useRef<HTMLButtonElement>(null)
  if (viewer === 'member') return <MemberNavigation active={home ? 'home' : 'events'} />
  const root = home ? '' : '/'
  return (
    <header
      className="top-bar"
      onKeyDown={(e) => {
        if (open && e.key === 'Escape') {
          setOpen(false)
          toggle.current?.focus()
        }
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false)
      }}
    >
      <div className="frame bar-inner">
        <Brand />
        <button
          type="button"
          className="mobile-toggle"
          ref={toggle}
          aria-label={open ? 'Close navigation' : 'Open navigation'}
          aria-expanded={open}
          aria-controls="primary-nav"
          onClick={() => setOpen(!open)}
        >
          {open ? <X /> : <Menu />}
        </button>
        <nav
          id="primary-nav"
          className={open ? 'expanded' : ''}
          aria-label="Primary navigation"
          onClick={() => setOpen(false)}
        >
          <a href="/events" aria-current={home ? undefined : 'page'}>
            Events
          </a>
          <a href={root + '#how-it-works'}>How it works</a>
          <a href={root + '#trust'}>Safety</a>
          <a href={root + '#faq'}>FAQ</a>
        </nav>
        <div className="bar-actions">
          {viewer === 'admin' ? (
            <a className="button small" href="/admin" aria-label="Admin dashboard">
              Dashboard
            </a>
          ) : (
            <>
              <a href="/login">Log in</a>
              <a className="button small" href="/register">
                Sign up
              </a>
            </>
          )}
        </div>
      </div>
    </header>
  )
}

const links = [
  ['events', '/events', 'Events', CalendarDays],
  ['bookings', '/app/bookings', 'Bookings', Ticket],
  ['community', '/community', 'Community', UsersRound],
  ['notifications', '/app/notifications', 'Updates', Bell],
  ['profile', '/app/profile', 'Profile', CircleUserRound],
] as const

export function MemberNavigation({ active }: { active: (typeof links)[number][0] | 'home' }) {
  return (
    <header className="top-bar member-bar">
      <div className="frame bar-inner">
        <Brand />
        <nav className="member-links" aria-label="Member navigation">
          {links.map(([id, to, label, Icon]) => (
            <Link key={id} to={to} aria-current={id === active ? 'page' : undefined}>
              <Icon aria-hidden="true" />
              {label}
            </Link>
          ))}
        </nav>
        <NotificationCenter />
      </div>
    </header>
  )
}
