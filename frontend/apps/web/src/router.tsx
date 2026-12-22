import {
  Outlet,
  useRouterState,
  createRootRoute,
  createRoute,
  createRouter,
  redirect,
} from '@tanstack/react-router'
import { lazy, Suspense, useEffect } from 'react'
import { getMe } from './lib/account-api'
import { LandingPage } from './routes/LandingPage'
import { LoginPage } from './routes/LoginPage'
import { SecurityLinkPage } from './routes/SecurityLinkPage'
import { ProfilePage } from './routes/ProfilePage'
import { RegisterPage } from './routes/RegisterPage'
import { EventsPage } from './routes/EventsPage'
import { EventDetailPage } from './routes/EventDetailPage'
import { CommunityPage } from './routes/CommunityPage'
import { SampleCommunity } from './routes/SampleCommunity'
import { practiceMode } from './lib/practice'
import { CommunityProfilePage } from './routes/CommunityProfilePage'
import { BookingsPage } from './routes/BookingsPage'
import { NotificationsPage } from './routes/NotificationsPage'
import { AppealPage } from './routes/AppealPage'
import { myModerationActions } from './lib/account-api'
const AdminPage = lazy(() => import('./routes/AdminPage').then((module) => ({ default: module.AdminPage })))
const AdminRoute = () => (
  <Suspense
    fallback={
      <main className="admin-loading">
        <p>Opening the protected workspace…</p>
      </main>
    }
  >
    <AdminPage />
  </Suspense>
)

const titles: Record<string, string> = {
  '/': 'Dating events in Sri Lanka',
  '/events': 'Explore events',
  '/login': 'Log in',
  '/register': 'Create an account',
  '/app/profile': 'My profile',
  '/app/bookings': 'My bookings',
  '/app/notifications': 'Updates',
  '/community': 'Community',
  '/sample-community': 'Sample profiles',
  '/admin': 'Administration',
  '/appeal': 'Request a review',
  '/verify-email': 'Verify email',
  '/forgot-password': 'Account recovery',
  '/reset-password': 'Reset password',
}

function AppPage() {
  const path = useRouterState({ select: (state) => state.location.pathname })
  useEffect(() => {
    const title =
      titles[path] ??
      (path.startsWith('/events/')
        ? 'Event details'
        : path.startsWith('/community/')
          ? 'Community profile'
          : 'Page unavailable')
    document.title = title + ' · MatchMate'
  }, [path])
  return (
    <>
      <a
        className="skip-link"
        href="#page-content"
        onClick={(event) => {
          const content = document.querySelector<HTMLElement>('main')
          if (!content) return
          event.preventDefault()
          const target = content.querySelector<HTMLElement>('h1') ?? content
          target.tabIndex = -1
          target.focus()
        }}
      >
        Skip to content
      </a>
      <Outlet />
    </>
  )
}
const rootRoute = createRootRoute({
  component: AppPage,
  notFoundComponent: () => (
    <main className="frame workspace">
      <h1>Page unavailable</h1>
      <a className="text-link" href="/">
        Return home
      </a>
    </main>
  ),
})
const indexRoute = createRoute({ getParentRoute: () => rootRoute, path: '/', component: LandingPage })
const registerRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/register',
  component: RegisterPage,
})
const loginRoute = createRoute({ getParentRoute: () => rootRoute, path: '/login', component: LoginPage })
const verifyRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/verify-email',
  component: () => <SecurityLinkPage mode="verify" />,
})
const forgotRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/forgot-password',
  component: () => <SecurityLinkPage mode="forgot" />,
})
const resetRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/reset-password',
  component: () => <SecurityLinkPage mode="reset" />,
})
const appealRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/appeal',
  beforeLoad: async () => {
    try {
      await myModerationActions()
    } catch {
      throw redirect({ to: '/login' })
    }
  },
  component: AppealPage,
})
const eventsRoute = createRoute({ getParentRoute: () => rootRoute, path: '/events', component: EventsPage })
const sampleCommunityRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sample-community',
  beforeLoad: () => {
    if (!practiceMode) throw redirect({ to: '/community' })
  },
  component: SampleCommunity,
})
const eventDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/events/$eventId',
  component: EventDetailPage,
})

const memberGroup = createRoute({
  getParentRoute: () => rootRoute,
  id: 'member-access',
  beforeLoad: async () => {
    try {
      return { me: await getMe() }
    } catch {
      throw redirect({ to: '/login' })
    }
  },
  component: Outlet,
})
const profileRoute = createRoute({
  getParentRoute: () => memberGroup,
  path: '/app/profile',
  component: ProfilePage,
})
const bookingsRoute = createRoute({
  getParentRoute: () => memberGroup,
  path: '/app/bookings',
  component: BookingsPage,
})
const notificationsRoute = createRoute({
  getParentRoute: () => memberGroup,
  path: '/app/notifications',
  component: NotificationsPage,
})
const communityRoute = createRoute({
  getParentRoute: () => memberGroup,
  path: '/community',
  component: CommunityPage,
})
const communityProfileRoute = createRoute({
  getParentRoute: () => memberGroup,
  path: '/community/$profileId',
  component: CommunityProfilePage,
})

const adminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/admin',
  beforeLoad: async () => {
    try {
      const me = await getMe()
      if (!me.account.roles.includes('admin')) throw new Error('forbidden')
      return { me }
    } catch {
      throw redirect({ to: '/login' })
    }
  },
  component: AdminRoute,
})

const routeTree = rootRoute.addChildren([
  indexRoute,
  registerRoute,
  loginRoute,
  verifyRoute,
  forgotRoute,
  resetRoute,
  appealRoute,
  eventsRoute,
  sampleCommunityRoute,
  eventDetailRoute,
  adminRoute,
  memberGroup.addChildren([
    profileRoute,
    bookingsRoute,
    notificationsRoute,
    communityRoute,
    communityProfileRoute,
  ]),
])
export const router = createRouter({ routeTree })
declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
