import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useForm } from '@tanstack/react-form'
import { z } from 'zod'
import { ApiProblem, register } from '../lib/account-api'
import { registrationEnabled } from '../lib/feature-availability'

const schema = z.object({ username: z.string().regex(/^[a-z][a-z0-9_]{2,31}$/).refine(value => !value.startsWith('user_') && !['admin','support','moderator'].includes(value)), password: z.string().min(12), nickname: z.string().min(2).max(40), dateOfBirth: z.string().min(10), consent: z.boolean().refine(Boolean) })
const steps = ['Identity', 'The veil', 'Visibility', 'Vow']
type FormShape = { username: string; password: string; nickname: string; dateOfBirth: string; consent: boolean }

export function RegisterPage() {
  if (!registrationEnabled) return <RegistrationUnavailablePage />
  return <RegistrationFormPage />
}

function RegistrationUnavailablePage() {
  const [message, setMessage] = useState('')
  return <main className="register-page">
    <div className="register-atmosphere" aria-hidden="true" />
    <header className="register-header">
      <Link className="register-brand" to="/"><img src="/brand/matchmate-logo-nav.png" alt="" /><span>MatchMate</span></Link>
      <nav><a href="/#about">How it works</a><a href="/#trust">Privacy</a><Link to="/login">Sign in</Link></nav>
    </header>
    <section className="register-stage" aria-labelledby="register-title">
      <div className="register-intro"><p>Coming soon</p><h1 id="register-title">Your journey <em>starts soon.</em></h1><span>Account registration is temporarily unavailable.</span></div>
      <div className="registration-unavailable-card">
        <h2>Create your private profile</h2>
        <p>Choose a registration method to see its current availability.</p>
        <button className="button" type="button" onClick={() => setMessage('Username registration is temporarily unavailable.')}>Register with username</button>
        <button className="login-google" type="button" onClick={() => setMessage('Google registration will be available in a future release.') }><img src="/brand/google-g.png" alt="" width="20" height="20" /> Sign up with Google</button>
        {message && <p className="form-message" role="status">{message}</p>}
        <p>Already a member? <Link to="/login">Sign in</Link></p>
      </div>
    </section>
  </main>
}

function RegistrationFormPage() {
  const [step, setStep] = useState(0)
  const [message, setMessage] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const form = useForm({
    defaultValues: { username: '', password: '', nickname: '', dateOfBirth: '', consent: false },
    onSubmit: async ({ value }) => {
      setMessage('')
      const error = stepError(step, value)
      if (error) { setMessage(error); return }
      if (step < 3) { setStep(step + 1); return }
      if (!schema.safeParse(value).success) { setMessage('Check every field and use a password of at least 12 characters.'); return }
      try {
        const result = await register(toRegistrationRequest(value))
        if (result.me.account.id) setMessage('Your private profile was created. You can now sign in with your username and password.')
      } catch (error) { setMessage(error instanceof TypeError ? 'Cannot reach the registration server. Check that the GraphQL backend is running.' : (error as ApiProblem).detail ?? 'Registration failed. Please try again.') }
    },
  })

  return <main className="register-page">
    <div className="register-atmosphere" aria-hidden="true" />
    <header className="register-header">
      <Link className="register-brand" to="/"><img src="/brand/matchmate-logo-nav.png" alt="" /><span>MatchMate</span></Link>
      <nav><a href="/#about">How it works</a><a href="/#trust">Privacy</a><Link to="/login">Sign in</Link></nav>
    </header>
    <section className="register-stage" aria-labelledby="register-title">
      <div className="register-intro"><p>Begin your journey</p><h1 id="register-title">Create your <em>private profile.</em></h1><span>Start with the essentials. Your identity and matching preferences remain private by default.</span></div>
      <div className="register-card">
        <ol className="register-steps" aria-label="Profile creation steps">{steps.map((label, index) => <li key={label} className={index === step ? 'current' : index < step ? 'complete' : ''}><b>{index < step ? '✓' : index + 1}</b><span>{label}</span></li>)}</ol>
        <form onSubmit={(event) => { event.preventDefault(); void form.handleSubmit() }}>
          {step === 0 && <><h2>Essential origins</h2><p>Use a nickname for the profile other members may see. Your exact date of birth only confirms adulthood.</p><div className="register-fields"><Field form={form} name="nickname" label="Nickname" placeholder="Choose a name to be known by" /><Field form={form} name="dateOfBirth" label="Date of birth" type="date" /></div></>}
          {step === 1 && <><h2>Behind the veil</h2><p>Choose a private username and password. Keep them safe: account recovery is temporarily unavailable.</p><div className="register-fields"><Field form={form} name="username" label="Username" placeholder="lowercase letters, digits, underscores" /><form.Field name="password">{(field: any) => <label><span>Password</span><div className="register-password"><input autoComplete="new-password" type={showPassword ? 'text' : 'password'} placeholder="At least 12 characters" value={field.state.value} onChange={(event) => field.handleChange(event.target.value)} /><button type="button" onClick={() => setShowPassword(!showPassword)}>{showPassword ? 'Hide' : 'Show'}</button></div></label>}</form.Field></div></>}
          {step === 2 && <><h2>You control the reveal</h2><p>You can complete the community profile at your own pace. Nothing is visible until you choose community visibility and moderation approves it.</p><div className="visibility-rules"><p><b>Always private</b>Username, exact date of birth, matching preferences, and deal-breakers.</p><p><b>Only with your approval</b>Nickname, broad location, bio, age band, and interests.</p></div></>}
          {step === 3 && <><h2>Your privacy vow</h2><p>MatchMate is for adults seeking respectful, consent-led connections. Confirm the privacy terms to create your account.</p><form.Field name="consent">{(field: any) => <label className="register-consent"><input type="checkbox" checked={field.state.value} onChange={(event) => field.handleChange(event.target.checked)} /><span>I am 18 or older and accept the privacy terms. I understand my profile is private until I choose otherwise.</span></label>}</form.Field></>}
          <div className="register-actions">{step > 0 && <button type="button" onClick={() => { setMessage(''); setStep(step - 1) }}>Back</button>}<button className="button" type="submit">{step === 3 ? 'Create private profile' : 'Continue journey'} →</button></div>
        </form>
        {message && <p className="form-message" role="status">{message}</p>}
      </div>
      <p className="register-existing">Already have an account? <Link to="/login">Sign in</Link></p>
    </section>
  </main>
}

function Field({ form, name, label, type = 'text', placeholder }: { form: any; name: keyof FormShape; label: string; type?: string; placeholder?: string }) { return <form.Field name={name}>{(field: any) => <label><span>{label}</span><input type={type} placeholder={placeholder} value={field.state.value} onChange={(event) => field.handleChange(event.target.value)} /></label>}</form.Field> }
function stepError(step: number, value: FormShape) { if (step === 0 && (!value.nickname.trim() || value.dateOfBirth.length < 10)) return 'Add a nickname and your date of birth to continue.'; if (step === 1 && (!schema.shape.username.safeParse(value.username.trim().toLowerCase()).success || value.password.length < 12)) return 'Use an available username (3–32 lowercase letters, digits, or underscores) and a password with at least 12 characters.'; if (step === 3 && !value.consent) return 'Please confirm that you are 18 or older and accept the privacy terms.'; return '' }
export function toRegistrationRequest(value: FormShape) { return { username: value.username.trim().toLowerCase(), password: value.password, nickname: value.nickname, dateOfBirth: value.dateOfBirth, consentVersion: 'privacy-2026-08' } }
