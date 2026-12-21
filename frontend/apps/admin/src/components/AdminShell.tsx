import type { ReactNode } from 'react'
import type { AdminAccount } from '../lib/api'

export type AdminView = 'dashboard' | 'events' | 'registrations' | 'matchmaking'

const navigation: Array<{ id: AdminView; icon: string; label: string }> = [
  { id: 'dashboard', icon: 'M3 10L12 3L21 10V21H15V14H9V21H3Z', label: 'Overview' },
  { id: 'events', icon: 'M4 5H20V21H4ZM8 3V7M16 3V7M4 10H20', label: 'Event manager' },
  { id: 'registrations', icon: 'M9 4H4V21H20V4H15M9 3H15V7H9ZM8 13L11 16L16 11', label: 'Registrations' },
  { id: 'matchmaking', icon: 'M12 21L4 13C-2 7 6 0 12 6C18 0 26 7 20 13Z', label: 'Matchmaking' },
]

export function AdminShell({
  account,
  active,
  onNavigate,
  onSignOut,
  children,
}: {
  account: AdminAccount
  active: AdminView
  onNavigate: (view: AdminView) => void
  onSignOut: () => Promise<void>
  children: ReactNode
}) {
  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <div className="admin-brand" aria-label="MatchMate administration">
          <img src="/brand/matchmate-logo-nav.png" width="44" height="44" alt="" />
          <div>
            <strong>MatchMate</strong>
            <small>Administration</small>
          </div>
        </div>

        <nav aria-label="Administration navigation">
          {navigation.map((item) => (
            <button
              key={item.id}
              aria-current={active === item.id ? 'page' : undefined}
              type="button"
              className={active === item.id ? 'is-active' : ''}
              onClick={() => onNavigate(item.id)}
            >
              <span aria-hidden="true">
                <svg
                  width="19"
                  height="19"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.7"
                >
                  <path d={item.icon} />
                </svg>
              </span>
              {item.label}
            </button>
          ))}
        </nav>

        <div className="admin-identity">
          <span aria-hidden="true">AD</span>
          <div>
            <strong>{account.username || account.email || 'Administrator'}</strong>
            <small>Administrator</small>
          </div>
          <button type="button" onClick={() => void onSignOut()}>
            Sign out
          </button>
        </div>
      </aside>

      <div className="admin-stage">
        <header className="admin-topbar">
          <button className="mobile-brand" type="button" onClick={() => onNavigate('dashboard')}>
            <img src="/brand/matchmate-logo-nav.png" width="34" height="34" alt="" /> MatchMate
          </button>
          <button type="button" className="ghost-action" onClick={() => void onSignOut()}>
            Sign out
          </button>
        </header>
        <main className="admin-content" tabIndex={-1}>
          {children}
        </main>
      </div>
    </div>
  )
}
