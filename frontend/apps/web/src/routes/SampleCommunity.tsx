import { PublicNavigation } from '../components/MemberNavigation'
import { profiles } from '../practice.json'
import './CommunityPage.css'

// This public example never uses the member API or authenticated profile routes.
export function SampleCommunity() {
  return (
    <>
      <PublicNavigation />
      <main className="workspace frame community-page">
        <div className="page-heading">
          <div>
            <h1>Community</h1>
            <p>These sample profiles are fictional.</p>
          </div>
          <a className="text-link" href="/events">Explore events →</a>
        </div>
        <section className="community-grid" aria-label="Sample profiles">
          {profiles.map(({ nickname, city, interest }, index) => (
            <article key={nickname} className="community-card">
              <div className={`community-avatar tone-${index % 4}`} aria-hidden="true">
                <span>{nickname[0]}</span>
              </div>
              <p className="community-card-location">{city}</p>
              <h2>{nickname}</h2>
              <div className="community-interests"><span>{interest}</span></div>
            </article>
          ))}
        </section>
      </main>
    </>
  )
}
