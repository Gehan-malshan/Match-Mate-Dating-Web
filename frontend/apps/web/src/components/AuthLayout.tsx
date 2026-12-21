import { useState, type ReactNode } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { Brand } from './MemberNavigation'
import './AuthLayout.css'

export function selectedEvent() {
  const id = new URLSearchParams(window.location.search).get('event')
  return id && /^[a-z0-9_-]{1,96}$/i.test(id) ? id : ''
}

export function authPath(path: '/login' | '/register') {
  const id = selectedEvent()
  return id ? path + '?event=' + encodeURIComponent(id) : path
}

export function AuthLayout({ title, children }: { title: string; children: ReactNode }) {
  const id = selectedEvent()
  return (
    <main className="auth-layout">
      <div className="auth-photo" aria-hidden="true" />
      <section className="auth-body">
        <header>
          <Brand />
          <a className="text-link" href={id ? '/events/' + id : '/events'}>
            {id ? 'Back to event' : 'Browse events'}
          </a>
        </header>
        <div className="login-card">
          <h1>{title}</h1>
          {children}
        </div>
      </section>
    </main>
  )
}

export function PasswordInput({
  value,
  onChange,
  creating = false,
}: {
  value: string
  onChange: (value: string) => void
  creating?: boolean
}) {
  const [show, setShow] = useState(false)
  return (
    <div className="password-field">
      <label htmlFor="password">Password</label>
      <div className="password-control">
        <input
          id="password"
          name="password"
          type={show ? 'text' : 'password'}
          autoComplete={creating ? 'new-password' : 'current-password'}
          required
          minLength={creating ? 12 : undefined}
          maxLength={creating ? 128 : undefined}
          aria-describedby={creating ? 'password-help' : undefined}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <button
          type="button"
          aria-label={show ? 'Hide password' : 'Show password'}
          aria-pressed={show}
          onClick={() => setShow(!show)}
        >
          {show ? <EyeOff size={20} /> : <Eye size={20} />}
        </button>
      </div>
      {creating && (
        <small id="password-help">
          Use 12–128 characters. Save your password because account recovery is unavailable.
        </small>
      )}
    </div>
  )
}
