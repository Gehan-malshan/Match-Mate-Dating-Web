import { useState } from 'react'
import { useForm } from '@tanstack/react-form'
import { z } from 'zod'
import { AuthLayout, PasswordInput, authPath } from '../components/AuthLayout'
import { type ApiProblem, register } from '../lib/account-api'
import { registrationEnabled } from '../lib/feature-availability'
import { practiceMode } from '../lib/practice'

const username = z
  .string()
  .regex(/^[a-z][a-z0-9_]{2,31}$/)
  .refine((value) => !value.startsWith('user_') && !['admin', 'support', 'moderator'].includes(value))
type FormShape = { username: string; password: string; nickname: string; dateOfBirth: string; consent: boolean }

export function RegisterPage() {
  return registrationEnabled || practiceMode ? <RegistrationFormPage /> : <RegistrationUnavailablePage />
}

function RegistrationUnavailablePage() {
  const [message, setMessage] = useState('')
  return (
    <AuthLayout title="Registration is paused">
      <p>New accounts are temporarily unavailable.</p>
      <button
        className="button secondary"
        onClick={() => setMessage('Username registration is temporarily unavailable.')}
      >
        Register with username
      </button>
      <button
        className="login-google"
        onClick={() => setMessage('Google registration will be available in a future release.')}
      >
        <img src="/brand/google-g.png" alt="" width="20" height="20" /> Sign up with Google
      </button>
      {message && <p role="status">{message}</p>}
      <a className="text-link" href={authPath('/login')}>
        Log in to an existing account
      </a>
    </AuthLayout>
  )
}

function RegistrationFormPage() {
  const [message, setMessage] = useState('')
  const [created, setCreated] = useState(false)
  const [invalid, setInvalid] = useState('')
  function showError(field: string, detail: string) {
    setInvalid(field)
    setMessage(detail)
    if (field) document.getElementById(field)?.focus()
  }
  const fieldState = (name: string) => ({
    id: name,
    'aria-invalid': invalid === name,
    'aria-errormessage': invalid === name ? 'registration-error' : undefined,
  })
  const form = useForm({
    defaultValues: { username: '', password: '', nickname: '', dateOfBirth: '', consent: false },
    onSubmit: async ({ value }) => {
      const input = toRegistrationRequest(value)
      if (!username.safeParse(input.username).success) {
        showError(
          'username',
          'Choose a different username. Start with a letter and avoid reserved names like admin, support, moderator or user_.',
        )
        return
      }
      if (input.nickname.length < 2) {
        showError('nickname', 'Use at least two characters for your nickname.')
        return
      }
      const birth = new Date(input.dateOfBirth)
      birth.setUTCFullYear(birth.getUTCFullYear() + 18)
      if (!Number.isFinite(birth.getTime()) || birth.getTime() > Date.now()) {
        showError('dateOfBirth', 'Check your date of birth. You must be at least 18 to join.')
        return
      }
      if (!value.consent) return
      setInvalid('')
      setMessage('')
      try {
        const result = await register(input)
        if (result.me.account.id) {
          form.reset()
          setCreated(true)
        }
      } catch (error) {
        const problem = error as ApiProblem
        const fields = problem.fields ?? problem.fieldErrors
        if (fields?.nickname) showError('nickname', 'Use 2–40 characters without contact details.')
        else if (fields?.dateOfBirth)
          showError('dateOfBirth', 'Enter a valid date of birth. You must be 18 or older.')
        else if (fields?.username) showError('username', 'Choose another username.')
        else
          showError(
            '',
            problem.detail ?? 'We couldn’t create your account. Check your connection and try again.',
          )
      }
    },
  })
  if (created)
    return (
      <AuthLayout title="You’re all set">
        <p role="status">Your private profile was created. Log in with your new username and password.</p>
        <a className="button" href={authPath('/login')}>
          Log in
        </a>
      </AuthLayout>
    )
  return (
    <AuthLayout title="Create an account">
      {practiceMode ? <p role="status">Registration is paused. <a href="/sample-community">Explore sample profiles</a> instead.</p>
        : <p>Your profile starts private. Only your approved introduction can appear in Community if you opt in.</p>}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!practiceMode) void form.handleSubmit()
        }}
      >
        <fieldset disabled={practiceMode}>
          <div className="identity-fields">
            <form.Field name="nickname">
              {(field) => (
                <label>
                  Nickname
                  <input
                    {...fieldState('nickname')}
                    required
                    minLength={2}
                    maxLength={40}
                    autoComplete="nickname"
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value)}
                  />
                </label>
              )}
            </form.Field>
            <form.Field name="dateOfBirth">
              {(field) => (
                <label>
                  Date of birth
                  <input
                    {...fieldState('dateOfBirth')}
                    required
                    type="date"
                    max={new Date().toISOString().slice(0, 10)}
                    autoComplete="bday"
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value)}
                  />
                </label>
              )}
            </form.Field>
          </div>
          <form.Field name="username">
            {(field) => (
              <div>
                <label>
                  Username
                  <input
                    {...fieldState('username')}
                    required
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    minLength={3}
                    maxLength={32}
                    aria-describedby="username-help"
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value)}
                  />
                </label>
                <small id="username-help">
                  Private login name. Use 3–32 letters, numbers or underscores, starting with a letter.
                </small>
              </div>
            )}
          </form.Field>
          <form.Field name="password">
            {(field) => <PasswordInput creating value={field.state.value} onChange={field.handleChange} />}
          </form.Field>
          <form.Field name="consent">
            {(field) => (
              <label className="consent">
                <input
                  type="checkbox"
                  required
                  checked={field.state.value}
                  onChange={(e) => field.handleChange(e.target.checked)}
                />
                I’m 18 or older and accept the privacy terms. My date of birth and matching preferences stay
                private.
              </label>
            )}
          </form.Field>
          {message && (
            <p role="alert" id="registration-error">
              {message}
            </p>
          )}
          <form.Subscribe selector={(state) => state.isSubmitting}>
            {(busy) => (
              <button className="login-submit" type="submit" disabled={busy}>
                {busy ? 'Creating account…' : 'Create account'}
              </button>
            )}
          </form.Subscribe>
        </fieldset>
      </form>
      <p className="auth-link">
        Already a member? <a href={authPath('/login')}>Log in</a>
      </p>
    </AuthLayout>
  )
}

export function toRegistrationRequest(value: FormShape) {
  return {
    username: value.username.trim().toLowerCase(),
    password: value.password,
    nickname: value.nickname.trim(),
    dateOfBirth: value.dateOfBirth,
    consentVersion: 'privacy-2026-08',
  }
}
