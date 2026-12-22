import { events, profiles } from './practice.json'
import './practice.css'

export async function apiAvailable(request = fetch) {
  try {
    const response = await request('/graphql', {
      method: 'POST',
      credentials: 'omit',
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'query Events { events(limit:1) { items { eventId } } }' }),
    })
    return response.ok && Array.isArray((await response.json()).data?.events?.items)
  } catch {
    return false
  }
}

export function PracticePreview() {
  return <main className="practice-preview">
    <header>
      <img src="/brand/matchmate-logo-nav.png" width="46" alt="" />
      <strong>MatchMate</strong>
      <button onClick={() => window.location.reload()}>Retry connection</button>
    </header>
    <h1>Explore the <em>community</em></h1>
    <p>Read-only preview · The live service is unavailable. These events and profiles are fictional.
      Sign-in and reservations are paused.</p>
    <h2>Practice events</h2>
    <section aria-label="Practice events">{events.map(event =>
      <article key={event.name}>
        <small>{event.city} · Free · {event.capacity} places</small>
        <h3>{event.name}</h3>
        <p>{event.description}</p>
      </article>)}</section>
    <h2>Sample profiles</h2>
    <section aria-label="Sample profiles">{profiles.map(person =>
      <article key={person.nickname}>
        <h3>{person.nickname}</h3>
        <p>{person.city} · {person.interest}</p>
      </article>)}</section>
  </main>
}
