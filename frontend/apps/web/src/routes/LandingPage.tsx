import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, ArrowLeft, CalendarDays, ChevronDown, MapPin, ShieldCheck } from 'lucide-react'
import { Brand, PublicNavigation, useViewer } from '../components/MemberNavigation'
import { EventCard, soonest } from '../components/EventCard'
import { listEvents } from '../lib/event-api'
import { practiceMode } from '../lib/practice'
import './LandingPage.css'

const stories = [
  {
    image: 'hero-couple-v2',
    title: 'Less swiping.',
    accent: 'More chemistry.',
    copy: 'Meet singles at hosted gatherings, from casual coffee dates to rooftop evenings.',
  },
  {
    image: 'rooftop-event',
    title: 'A night out.',
    accent: 'A new connection.',
    copy: 'Pick a gathering that fits your schedule. See the price and area before reserving a seat.',
  },
  {
    image: 'social-preview',
    title: 'Meet in person.',
    accent: 'At your pace.',
    copy: 'Get to know each other in conversation. Your contact details stay private.',
  },
]

const steps = [
  ['Find an event', 'Compare dates, locations and ticket prices. You can browse before signing up.'],
  [
    'Create your profile',
    'Choose a nickname. Add your interests and private matching preferences when you’re ready.',
  ],
  ['Reserve a seat', 'Sign in and book while registration is open. Check your booking for payment details.'],
  ['Meet in person', 'Join the event for hosted introductions. There’s no member-to-member chat.'],
  ['Connect by mutual choice', 'Sharing contact details requires consent from both people.'],
]
const questions = [
  ['Who can join?', 'MatchMate is for adults aged 18 and over. Your date of birth is private.'],
  [
    'How does matching work?',
    'We use rules based on preferences, deal-breakers and shared values. Organizers review introductions. We don’t use machine learning.',
  ],
  [
    'What can other members see?',
    'Your profile starts private. If you choose Community visibility, only approved fields like your nickname, age range, broad area, bio and interests can appear.',
  ],
  [
    'Can I pay at the venue?',
    'Check the ticket options on the event page. For a venue booking, reserve first and pay at the entrance. A confirmed seat may still have a payment due.',
  ],
]

export function LandingPage() {
  const { data: viewer } = useViewer()
  const events = useQuery({ queryKey: ['events'], queryFn: () => listEvents(), staleTime: 30_000 })
  const [index, setIndex] = useState(0)
  const story = stories[index]
  return (
    <div className="landing-page" id="top">
      <PublicNavigation home viewer={viewer} />
      <main>
        <section className="home-hero" aria-label="Dating events in Sri Lanka">
          <img
            key={story.image}
            className="home-scene"
            fetchPriority="high"
            alt=""
            src={'/images/matchmate-' + story.image + '.png'}
          />
          <div className="frame hero-inner">
            <div className="hero-message" aria-live="polite" aria-atomic="true">
              <p className="place">
                <MapPin size={17} /> Dating events in Sri Lanka
              </p>
              <h1>
                {story.title} <em>{story.accent}</em>
              </h1>
              <p>{story.copy}</p>
            </div>
            <div className="hero-links">
              <a className="button" href="/events">
                Explore events <ArrowRight />
              </a>
              <a href="#how-it-works">
                How it works <ChevronDown size={17} />
              </a>
            </div>
            <div className="scene-actions">
              <span aria-hidden="true">
                0{index + 1} <i style={{ '--progress': (index + 1) / stories.length } as React.CSSProperties} />{' '}
                03
              </span>
              <button
                aria-label="Previous slide"
                onClick={() => setIndex((index + stories.length - 1) % stories.length)}
              >
                <ArrowLeft />
              </button>
              <button aria-label="Next slide" onClick={() => setIndex((index + 1) % stories.length)}>
                <ArrowRight />
              </button>
            </div>
          </div>
        </section>
        <section
          className="frame home-events"
          id="events"
          aria-labelledby="event-heading"
          aria-busy={events.isPending}
        >
          <div className="group-heading">
            <h2 id="event-heading">Upcoming events</h2>
            <a className="text-link" href="/events">
              View all events <ArrowRight />
            </a>
          </div>
          {events.isPending && <p role="status">Loading events…</p>}
          {events.isError && (
            <div className="empty" role="alert">
              Events are temporarily unavailable.
              <button className="button secondary" onClick={() => void events.refetch()}>
                Try again
              </button>
            </div>
          )}
          {events.data?.items.length === 0 && (
            <div className="empty">
              <CalendarDays />
              <h3>More dates coming soon</h3>
              <p>Check back here for new events and registration dates.</p>
            </div>
          )}
          <div className="public-grid">
            {soonest(events.data?.items ?? [])
              .slice(0, 3)
              .map((event) => (
                <EventCard key={event.eventId} event={event} />
              ))}
          </div>
        </section>
        <section id="how-it-works" className="frame walkthrough">
          <img
            loading="lazy"
            alt="Guests checking in at a rooftop event"
            src="/images/matchmate-event-checkin.png"
          />
          <div id="about">
            <h2>How it works</h2>
            <ol aria-label="How MatchMate works">
              {steps.map(([title, description]) => (
                <li key={title}>
                  <h3>{title}</h3>
                  <p>{description}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>
        <section className="frame help-section" id="trust">
          <div>
            <ShieldCheck />
            <h2>Privacy &amp; safety</h2>
            <p>
              Keep personal details off your profile. You can block a member from their profile, or speak to the
              host at an event.
            </p>
          </div>
          <div id="faq">
            <h2>Frequently asked questions</h2>
            {questions.map(([question, answer]) => (
              <details key={question}>
                <summary>
                  {question}
                  <ChevronDown />
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>
      </main>
      <footer className="frame home-footer">
        <Brand footer />
        <nav aria-label="Footer navigation">
          <a href="/events">Events</a>
          {practiceMode && <a href="/sample-community">Sample profiles</a>}
          <a href="#how-it-works">How it works</a>
          <a href="#trust">Privacy &amp; safety</a>
          <a href="#faq">FAQ</a>
        </nav>
        <a href="#top">Back to top ↑</a>
      </footer>
    </div>
  )
}
