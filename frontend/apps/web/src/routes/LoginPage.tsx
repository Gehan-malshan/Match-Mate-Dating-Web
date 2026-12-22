import { useEffect, useState } from 'react'
import { AuthLayout, PasswordInput, authPath, selectedEvent } from '../components/AuthLayout'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useForm } from '@tanstack/react-form'
import { ApiProblem, getMe, login, refresh } from '../lib/account-api'
import { practiceMode } from '../lib/practice'

export function LoginPage() {
  const [message, setMessage] = useState('')
  const client = useQueryClient()
  const eventId = selectedEvent()
  const navigate = useNavigate()

  useEffect(() => {
    if (practiceMode) return
    const query = new URLSearchParams(window.location.search)
    const googleError = query.get('googleError')
    if (googleError) {
      setMessage(
        googleError === 'GOOGLE_ACCOUNT_NOT_FOUND'
          ? 'Google sign in is available only to existing linked accounts.'
          : 'Google sign in could not be completed. Please try again.',
      )
      return
    }
    if (query.get('google') !== 'success') return
    void (async () => {
      try {
        if (!(await refresh())) throw new Error('Google session was not created')
        const me = await getMe()
        client.clear()
        if (me.account.roles.includes('admin')) await navigate({ to: '/admin' })
        else if (eventId) await navigate({ to: '/events/$eventId', params: { eventId } })
        else await navigate({ to: '/app/profile' })
      } catch {
        setMessage('Google sign in finished, but the session could not be restored. Please try again.')
      }
    })()
  }, [navigate, client, eventId])
  const form = useForm({
    defaultValues: { username: '', password: '' },
    onSubmit: async ({ value }) => {
      setMessage('')
      try {
        const { me, roles } = await login(value.username, value.password)
        client.clear()
        if (roles.length === 1 && roles[0] === 'appeal') {
          await navigate({ to: '/appeal' })
          return
        }
        if (!me) throw new Error('Account details are unavailable')
        if (me.account.roles.includes('admin')) {
          await navigate({ to: '/admin' })
          return
        }
        if (eventId) await navigate({ to: '/events/$eventId', params: { eventId } })
        else await navigate({ to: '/app/profile' })
      } catch (error) {
        setMessage((error as ApiProblem).detail ?? 'Sign in failed. Please try again.')
      }
    },
  })

  return (
    <AuthLayout title="Welcome back">
      {practiceMode ? <p role="status">Sign-in is paused. <a href="/events">Browse sample events</a> instead.</p>
        : <p>{eventId ? 'Log in to return to your event.' : 'Log in to your MatchMate account.'}</p>}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!practiceMode) void form.handleSubmit()
        }}
      >
        <fieldset disabled={practiceMode}>
          <form.Field name="username">
            {(field) => (
              <label>
                Username
                <input
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="Username or existing email"
                  required
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
              </label>
            )}
          </form.Field>
          <form.Field name="password">
            {(field) => <PasswordInput value={field.state.value} onChange={field.handleChange} />}
          </form.Field>
          {message && <p role="alert">{message}</p>}
          <form.Subscribe selector={(state) => state.isSubmitting}>
            {(busy) => (
              <button className="login-submit" type="submit" disabled={busy}>
                {busy ? 'Logging in…' : 'Log in'}
              </button>
            )}
          </form.Subscribe>
        </fieldset>
      </form>
      <div className="login-divider">or</div>
      <button
        className="login-google"
        disabled={practiceMode}
        type="button"
        onClick={() => {
          const url = import.meta.env.VITE_GRAPHQL_API_URL ?? 'http://localhost:8080/graphql'
          window.location.assign(new URL('/auth/google/start', new URL(url, window.location.origin)).toString())
        }}
      >
        <img src="/brand/google-g.png" alt="" width="20" height="20" />
        Continue with Google
      </button>
      <small>For accounts already linked to Google.</small>
      <p className="auth-link">
        New here? <a href={authPath('/register')}>Create an account</a>
      </p>
      <details>
        <summary>Can’t log in?</summary>
        <p>
          Existing email accounts can use their email as the username. Password recovery is currently
          unavailable. Contact support if you lose access.
        </p>
      </details>
    </AuthLayout>
  )
}
