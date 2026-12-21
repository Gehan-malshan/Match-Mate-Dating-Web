import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { selectedEvent } from '../components/AuthLayout'
import { LandingPage } from './LandingPage'

vi.mock('../lib/account-api', () => ({
  graphqlClient: { execute: vi.fn().mockRejectedValue({ status: 401 }) },
}))

vi.mock('../lib/event-api', () => ({
  eventImageUrl: () => undefined,
  listEvents: vi.fn().mockResolvedValue({
    items: [
      {
        eventId: 'preview-event-1',
        name: 'Preview Event',
        description: 'A public preview event for this page.',
        broadLocation: 'Colombo 03',
        timeZone: 'Asia/Colombo',
        startsAt: '2026-11-04T12:30:00Z',
        endsAt: '2026-11-04T15:30:00Z',
        registrationOpensAt: '2026-10-21T12:30:00Z',
        registrationClosesAt: '2026-11-03T12:30:00Z',
        price: '3000.00',
        currency: 'LKR',
        configuredCapacity: 36,
        matchingRulesetVersion: 'development-v1',
        status: 'PUBLISHED',
        version: 1,
      },
    ],
    limit: 12,
  }),
}))

function renderLandingPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <LandingPage />
    </QueryClientProvider>,
  )
}

describe('LandingPage', () => {
  it('lets guests browse events and view a listing without signing up', async () => {
    renderLandingPage()
    const nav = within(screen.getByRole('navigation', { name: 'Primary navigation' }))
    expect(nav.getByRole('link', { name: 'Events' })).toHaveAttribute('href', '/events')
    expect(screen.getByRole('link', { name: 'Explore events' })).toHaveAttribute('href', '/events')
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login')
    expect(screen.getByRole('link', { name: 'Sign up' })).toHaveAttribute('href', '/register')
    expect(await screen.findByRole('link', { name: 'View details for Preview Event' })).toHaveAttribute(
      'href',
      '/events/preview-event-1',
    )
    expect(screen.getByText('Announced')).toBeVisible()
  })

  it('links the approved brand, five steps and safety information', () => {
    const { container } = renderLandingPage()
    expect(container.querySelectorAll('img.brand-mark[src="/brand/matchmate-logo-nav.png"]')).toHaveLength(2)
    const process = screen.getByRole('list', { name: 'How MatchMate works' })
    expect(within(process).getAllByRole('listitem')).toHaveLength(5)
    expect(within(process).getByText(/member-to-member chat/i)).toBeVisible()
    expect(within(process).getByText(/consent from both people/i)).toBeVisible()
    expect(screen.getByText(/machine learning/i)).toBeInTheDocument()
    for (const link of within(screen.getByRole('navigation', { name: 'Primary navigation' })).getAllByRole(
      'link',
    )) {
      const href = link.getAttribute('href')
      if (href?.startsWith('#')) expect(container.querySelector(href)).toBeTruthy()
    }
  })
})

describe('event return destination', () => {
  it.each(['https://other.example', '/admin', '../admin', 'used?next=/admin'])(
    'ignores a non-event destination %s',
    (value) => {
      window.history.replaceState(null, '', '/login?event=' + encodeURIComponent(value))
      try {
        expect(selectedEvent()).toBe('')
      } finally {
        window.history.replaceState(null, '', '/')
      }
    },
  )
})

it('keeps discovery available when switching slides and returns to the start', () => {
  renderLandingPage()
  const first = screen.getByRole('heading', { level: 1 }).textContent
  fireEvent.click(screen.getByRole('button', { name: 'Next slide' }))
  expect(screen.getByRole('heading', { level: 1 }).textContent).not.toBe(first)
  expect(screen.getByRole('link', { name: 'Explore events' })).toHaveAttribute('href', '/events')
  fireEvent.click(screen.getByRole('button', { name: 'Previous slide' }))
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(first)
})
