import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import {
  ApiProblem,
  deleteMyAccount,
  getMe,
  logout,
  Me,
  updatePreferences,
  updateProfile,
} from '../lib/account-api'
import { MemberNavigation } from '../components/MemberNavigation'
import './ProfilePage.css'

const splitList = (value: FormDataEntryValue | null) =>
  String(value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
const initials = (nickname: string) =>
  nickname
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('') || 'M'
const ageBand = (dateOfBirth: string) => {
  const birth = new Date(`${dateOfBirth}T00:00:00`)
  const today = new Date()
  let age = today.getFullYear() - birth.getFullYear()
  if (today < new Date(today.getFullYear(), birth.getMonth(), birth.getDate())) age -= 1
  const start = Math.max(18, Math.floor(age / 5) * 5)
  return `${start}–${start + 4}`
}

export function ProfilePage() {
  const [me, setMe] = useState<Me>()
  const [message, setMessage] = useState('Loading your private profile…')
  const client = useQueryClient()
  const [section, setSection] = useState('Introduction')
  const navigate = useNavigate()

  useEffect(() => {
    getMe()
      .then((value) => {
        setMe(value)
        setMessage('')
      })
      .catch(() => void navigate({ to: '/login' }))
  }, [navigate])

  if (!me)
    return (
      <main className="veil-loading">
        <div className="veil-loader" aria-hidden="true" />
        <p role="status">{message}</p>
      </main>
    )

  const profile = me.profile
  const preferences = me.preferences
  const communityEnabled = profile.visibility === 'COMMUNITY' && profile.approval === 'APPROVED'

  return (
    <main className="veil-page">
      <MemberNavigation active="profile" />

      <section className="workspace frame" aria-labelledby="veil-title">
        <div className="page-heading">
          <div>
            <h1 id="veil-title">My profile</h1>
            <p>Manage what you share and what stays private.</p>
          </div>
          <button
            className="button secondary small"
            type="button"
            onClick={async () => {
              try {
                await logout()
                client.clear()
                await navigate({ to: '/' })
              } catch {
                setMessage('Sign out failed. Please try again.')
              }
            }}
          >
            Sign out
          </button>
        </div>
        <div className="profile-sections" role="group" aria-label="Profile sections">
          {['Introduction', 'Matching preferences', 'Account'].map((label) => (
            <button
              key={label}
              type="button"
              aria-pressed={section === label}
              onClick={() => {
                setSection(label)
                setMessage('')
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="veil-grid">
          <aside className="veil-side">
            <section className="veil-card veil-preview" aria-labelledby="preview-title">
              <div className="veil-avatar" aria-hidden="true">
                <span>{initials(profile.nickname)}</span>
              </div>
              <p className="veil-overline">Community preview</p>
              <h2 id="preview-title">{profile.nickname}</h2>
              <p className="veil-preview-meta">
                {ageBand(profile.dateOfBirth)} · {profile.broadLocation || 'Location stays private'}
              </p>
              <p className="veil-preview-bio">
                {profile.bio || 'Your approved introduction will appear here when you add a bio.'}
              </p>
              <div className="veil-chips">
                {profile.interests.length > 0 ? (
                  profile.interests.map((interest) => <span key={interest}>{interest}</span>)
                ) : (
                  <span className="is-empty">No interests added yet</span>
                )}
              </div>
              <div className="veil-preview-state">
                <span className={communityEnabled ? 'is-ready' : ''}>
                  {communityEnabled ? 'Visible to community' : 'Private preview only'}
                </span>
                <small>Review status · {profile.approval.toLowerCase()}</small>
              </div>
            </section>

            <Link className="text-link" to="/events">
              Explore events →
            </Link>
          </aside>

          <div className="veil-main">
            <div hidden={section !== 'Account'} className="veil-card account-settings">
              <h2>Account settings</h2>
              <p>
                Private username <strong>{me.account.username}</strong>
              </p>
              <p>Password recovery is unavailable. Contact support if you lose access.</p>
              <details className="veil-card veil-form">
                <summary>Delete my account</summary>
                <p>
                  Your profile will be hidden immediately and your account details and preferences removed.
                  Booking and payment records may be retained under the applicable retention policy.
                </p>
                <form
                  onSubmit={async (event) => {
                    event.preventDefault()
                    const data = new FormData(event.currentTarget)
                    if (String(data.get('confirm')) !== 'DELETE') {
                      setMessage('Type DELETE to confirm.')
                      return
                    }
                    try {
                      await deleteMyAccount(String(data.get('password')))
                      client.clear()
                      await navigate({ to: '/' })
                    } catch (error) {
                      setMessage((error as ApiProblem).detail ?? 'Could not delete your account.')
                    }
                  }}
                >
                  <label>
                    Current password
                    <input name="password" type="password" autoComplete="current-password" required />
                  </label>
                  <label>
                    Type DELETE to confirm
                    <input name="confirm" required />
                  </label>
                  <button type="submit">Delete my account</button>
                </form>
              </details>
            </div>
            <form
              hidden={section !== 'Introduction'}
              id="profile-introduction"
              className="veil-card veil-form"
              onSubmit={async (event) => {
                event.preventDefault()
                const data = new FormData(event.currentTarget)
                setMessage('Saving your profile…')
                try {
                  const updated = await updateProfile({
                    nickname: data.get('nickname'),
                    broadLocation: data.get('location'),
                    bio: data.get('bio'),
                    visibility: data.get('visibility'),
                    interests: splitList(data.get('interests')),
                    expectedVersion: profile.version,
                  })
                  setMe((current) => current && { ...current, profile: updated })
                  setMessage('Your profile was saved.')
                } catch (error) {
                  setMessage((error as ApiProblem).detail ?? 'Profile update failed.')
                }
              }}
            >
              <h2>Community introduction</h2>
              <p className="veil-form-copy">
                Choose Community below to share your introduction after moderator approval.
              </p>
              <div className="veil-field-grid">
                <label>
                  <span>Nickname</span>
                  <input
                    name="nickname"
                    minLength={2}
                    maxLength={40}
                    defaultValue={profile.nickname}
                    required
                  />
                </label>
                <label>
                  <span>Broad location</span>
                  <input
                    name="location"
                    maxLength={120}
                    defaultValue={profile.broadLocation}
                    placeholder="Colombo"
                  />
                </label>
                <label className="is-wide">
                  <span>Your introduction</span>
                  <textarea
                    name="bio"
                    maxLength={1000}
                    defaultValue={profile.bio}
                    placeholder="What do you enjoy doing?"
                  />
                </label>
                <label className="is-wide">
                  <span>Interests, separated by commas</span>
                  <input
                    name="interests"
                    defaultValue={profile.interests.join(', ')}
                    placeholder="Live music, hiking, cooking"
                  />
                </label>
                <label className="is-wide">
                  <span>Profile visibility</span>
                  <select
                    name="visibility"
                    defaultValue={profile.visibility === 'COMMUNITY' ? 'COMMUNITY' : 'PRIVATE'}
                  >
                    <option value="PRIVATE">Private — only you can view it</option>
                    <option value="COMMUNITY">Community — after moderation approval</option>
                  </select>
                </label>
              </div>
              <div className="veil-form-footer">
                <p>Contact details and social handles are not allowed in public profile text.</p>
                <button className="button" type="submit">
                  Save introduction
                </button>
              </div>
            </form>

            <form
              hidden={section !== 'Matching preferences'}
              className="veil-card veil-form veil-preferences"
              onSubmit={async (event) => {
                event.preventDefault()
                const data = new FormData(event.currentTarget)
                if (Number(data.get('minAge')) > Number(data.get('maxAge'))) {
                  setMessage('Minimum age must be less than or equal to maximum age.')
                  return
                }
                setMessage('Saving private matching preferences…')
                try {
                  const updated = await updatePreferences({
                    minAge: Number(data.get('minAge')),
                    maxAge: Number(data.get('maxAge')),
                    intentions: splitList(data.get('intentions')),
                    interestedIn: splitList(data.get('interestedIn')),
                    languages: splitList(data.get('languages')),
                    dealBreakers: splitList(data.get('dealBreakers')),
                  })
                  setMe((current) => current && { ...current, preferences: updated })
                  setMessage('Your private matching preferences were saved.')
                } catch (error) {
                  setMessage((error as ApiProblem).detail ?? 'Preference update failed.')
                }
              }}
            >
              <h2>Private matching preferences</h2>
              <p className="veil-form-copy">
                Only MatchMate uses these answers for introductions. Separate multiple answers with commas.
              </p>
              <div className="veil-field-grid">
                <label>
                  <span>Minimum age</span>
                  <input
                    name="minAge"
                    type="number"
                    min={18}
                    max={120}
                    defaultValue={preferences?.minAge ?? 25}
                    required
                  />
                </label>
                <label>
                  <span>Maximum age</span>
                  <input
                    name="maxAge"
                    type="number"
                    min={18}
                    max={120}
                    defaultValue={preferences?.maxAge ?? 40}
                    required
                  />
                </label>
                <label className="is-wide">
                  <span>Connection intentions</span>
                  <input
                    name="intentions"
                    defaultValue={preferences?.intentions.join(', ')}
                    placeholder="Long-term relationship"
                  />
                </label>
                <label>
                  <span>Interested in</span>
                  <input
                    name="interestedIn"
                    defaultValue={preferences?.interestedIn.join(', ')}
                    placeholder="Who you want to meet"
                  />
                </label>
                <label>
                  <span>Languages</span>
                  <input
                    name="languages"
                    defaultValue={preferences?.languages.join(', ')}
                    placeholder="Sinhala, Tamil, English"
                  />
                </label>
                <label className="is-wide">
                  <span>Deal-breakers</span>
                  <textarea
                    name="dealBreakers"
                    defaultValue={preferences?.dealBreakers.join(', ')}
                    placeholder="Private boundaries, separated by commas"
                  />
                </label>
              </div>
              <div className="veil-form-footer">
                <p>Private preferences are not part of your community profile.</p>
                <button className="button" type="submit">
                  Save preferences
                </button>
              </div>
            </form>
            {message && (
              <p className="veil-message" role="status">
                {message}
              </p>
            )}
          </div>
        </div>
      </section>
    </main>
  )
}
