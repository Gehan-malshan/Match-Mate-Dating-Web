import { useEffect, useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { useForm } from '@tanstack/react-form'
import { ApiProblem, getMe, login, refresh } from '../lib/account-api'

export function LoginPage() {
  const [message, setMessage] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const navigate = useNavigate()

  useEffect(() => {
    const query = new URLSearchParams(window.location.search)
    const googleError = query.get('googleError')
    if (googleError) {
      setMessage(googleError === 'GOOGLE_ACCOUNT_NOT_FOUND' ? 'Create and verify your MatchMate profile before using Google sign in.' : 'Google sign in could not be completed. Please try again.')
      return
    }
    if (query.get('google') !== 'success') return
    void (async () => {
      try {
        if (!await refresh()) throw new Error('Google session was not created')
        const me = await getMe()
        await navigate({ to: me.account.roles.includes('admin') ? '/admin' : '/app/profile' })
      } catch {
        setMessage('Google sign in finished, but the session could not be restored. Please try again.')
      }
    })()
  }, [navigate])
  const form = useForm({
    defaultValues: { email: '', password: '', totpCode: '' },
    onSubmit: async ({ value }) => {
      setMessage('')
      try {
        const { me, roles } = await login(value.email, value.password, value.totpCode)
        if (roles.length === 1 && roles[0] === 'appeal') {
          await navigate({ to: '/appeal' })
          return
        }
        if (!me) throw new Error('Account details are unavailable')
        if (me.account.roles.includes('admin')) {
          await navigate({ to: '/admin' })
          return
        }
        await navigate({ to: '/app/profile' })
      } catch (error) {
        setMessage((error as ApiProblem).detail ?? 'Sign in failed. Please try again.')
      }
    },
  })

  return (
    <main className="login-page">
      <div className="login-atmosphere" aria-hidden="true" />
      <div className="login-portrait" aria-hidden="true" />

      <header className="login-header">
        <Link className="login-brand" to="/" aria-label="MatchMate home">
          <img src="/brand/matchmate-logo-nav.png" alt="" width="48" height="48" />
          <span>MatchMate</span>
        </Link>
        <nav aria-label="Login page navigation">
          <a href="/#about">The experience</a>
          <a href="/#trust">Privacy and safety</a>
        </nav>
      </header>

      <section className="login-stage" aria-labelledby="login-title">
        <div className="login-card">
          <div className="login-welcome">
            <p className="login-kicker">Member sign in</p>
            <h1 id="login-title">Welcome <em>back.</em></h1>
            <p>Return to your private MatchMate space and pick up where you left off.</p>
          </div>

          <form onSubmit={(event) => { event.preventDefault(); void form.handleSubmit() }}>
            <form.Field name="email">
              {(field) => (
                <label className="login-field">
                  <span>Email address</span>
                  <input autoComplete="email" type="email" placeholder="name@example.com" required value={field.state.value} onBlur={field.handleBlur} onChange={(event) => field.handleChange(event.target.value)} />
                </label>
              )}
            </form.Field>

            <form.Field name="password">
              {(field) => (
                <label className="login-field">
                  <span>Password</span>
                  <div className="password-control">
                    <input autoComplete="current-password" type={showPassword ? 'text' : 'password'} required value={field.state.value} onBlur={field.handleBlur} onChange={(event) => field.handleChange(event.target.value)} />
                    <button type="button" className="password-toggle" aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} onClick={() => setShowPassword((visible) => !visible)}>
                      {showPassword ? 'Hide' : 'Show'}
                    </button>
                  </div>
                </label>
              )}
            </form.Field>

            <form.Field name="totpCode">{field=><label className="login-field"><span>Administrator authenticator code (if enabled)</span><input inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" value={field.state.value} onChange={event=>field.handleChange(event.target.value)} /></label>}</form.Field>

            <button className="login-submit" type="submit">Continue your journey <span aria-hidden="true">→</span></button>
          </form>

          {message && <p className="login-message" role="alert">{message}</p>}

          <div className="login-divider"><span>Private by design</span></div>
          <button className="login-google" type="button" onClick={() => {
            const graphqlURL = import.meta.env.VITE_GRAPHQL_API_URL ?? 'http://localhost:8080/graphql'
            window.location.assign(new URL('/auth/google/start', graphqlURL).toString())
          }}>
            <img src="/brand/google-g.png" alt="" width="20" height="20" /> Continue with Google
          </button>
          <p className="login-privacy-note">Your email, date of birth, and matching preferences stay private.</p>
          <p className="login-register">New to MatchMate? <Link to="/register">Create your private profile</Link></p>
          <p className="login-register"><Link to="/forgot-password">Forgot password?</Link> · <Link to="/verify-email">Resend verification email</Link></p>
        </div>

        <footer className="login-footer">
          <p>Anonymity is a form of care.</p>
          <span>Privacy and terms are being prepared for launch.</span>
        </footer>
      </section>
    </main>
  )
}
