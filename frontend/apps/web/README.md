# Unified MatchMate Web Application

The active signup form now collects a private username and password, adult DOB, nickname, and privacy consent; it does not collect email or offer Google signup. New members can sign in immediately. The shared login sends admins to `/admin` from Account-issued roles and needs no authenticator code. Existing email-linked users can enter their email in the username field during migration. The frontend registration flag defaults on for local development and off for production builds unless explicitly enabled; the staged publisher explicitly enables it after the Account/gateway migration and live smoke checks. Self-service recovery for email-free accounts is unavailable; users are told to contact the operator.

The admin Registrations table shows a member's private username when an email is absent. This field comes from the administrator-only Account identity lookup and is never part of public community discovery.

The AWS Spot rebuild also supports private S3/CloudFront hosting through the Terraform edge module. The trusted Jenkins publisher builds VITE_GRAPHQL_API_URL from infrastructure/deployments/staging.json and uploads index.html after its assets. The public API shares the same HTTPS website origin, preserving refresh-cookie behavior. This rollout enables username signup through the gateway while online payments and email delivery remain disabled. Existing owner/admin setup and verification rules remain enforced.

The staged frontend publisher builds with `VITE_REGISTRATION_ENABLED=true`, `VITE_EMAIL_DELIVERY_ENABLED=false`, and `VITE_ONLINE_PAYMENTS_ENABLED=false`. `/register` offers username/password signup; Google signup remains unavailable. The GraphQL gateway also enables username registration. Verification resend and legacy password recovery requests remain gated. The login page retains Google sign-in for an existing eligible email-linked account and uses Google's multicolor G asset. On event details, online checkout displays a future-release notice without creating a hold or initiating PayHere; venue booking remains available. The admin editor disables new online/both payment choices. These build flags are user-experience controls; GraphQL deployment flags are server enforcement. Rollback uses the previous frontend artifact and gateway configuration while preserving Account migration 3.

Password sign-in with an Account-issued `appeal` role opens `/appeal`, where the member can list their active action summaries and submit a private review request. This route never loads the ordinary profile. The GraphQL gateway and Moderation enforce ownership; regular member/admin routes remain unavailable. After reversal, sign in again to restore the normal route.

Account security routes include `/verify-email`, `/forgot-password`, and `/reset-password`. The shared login accepts an optional administrator authenticator code. The profile workspace offers password-confirmed account deletion. Security link pages use a `no-referrer` policy to reduce token leakage. Real email delivery requires SMTP configuration; the local development sink does not deliver recovery links. See `docs/runbooks/account-security.md`.

Published events now use their Event-owned image on the landing preview, event catalogue, and detail hero when `imageVersion>0`. Existing stock artwork remains the fallback. The browser fetches public bytes from the GraphQL gateway's narrow media route; no Event Service address or image bytes are embedded in GraphQL lists.

The single React and TanStack application supports role-separated member and administrator routes, registration, profile and preference management, safe community discovery, event discovery, ticket purchasing, event administration, deterministic matching operations, responses, and feedback.

## Implemented foundation and boundaries

Members and administrators share `/login`. The backend-issued role directs administrators to `/admin`; the member and administrator route groups restore the rotating session and reject unauthorized navigation. Frontend guards are user-experience controls only—the GraphQL gateway and owning services enforce authorization again.

- React + TypeScript.
- Bun for package management, workspace dependency installation, and script execution.
- Vite for the development server and production frontend build.
- TanStack Router for typed route/access structure.
- TanStack Query for server state; backend services remain authoritative.
- TanStack Form and Zod for accessible client validation; server validation is mandatory.
- Shared GraphQL session/HTTP client from `frontend/packages/graphql-client`.

The web app never connects directly to databases, RabbitMQ, PayHere secrets, or private service addresses. It calls the GraphQL BFF over HTTPS.

The repository uses one frontend lockfile: `bun.lock`. Do not add pnpm, npm, or Yarn lockfiles. Bun runs the checked-in Vite, ESLint, TypeScript, test, and build scripts; Bun's bundler is not the default frontend bundler unless a later ADR changes the Vite decision.

Implemented routes include the redesigned public `/` landing page, `/register`, `/login`, the authenticated `/app/profile` workspace, `/app/bookings`, `/app/notifications`, authenticated `/community` and `/community/$profileId` discovery/detail routes, public `/events`, and `/events/$eventId` discovery/detail routes. Registration uses TanStack Form and Zod before server-authoritative validation. The API client keeps access tokens in memory, sends refresh cookies only with credentialed requests, retries once after refresh, and never writes tokens or private profile data to browser storage. The Midnight Chemistry profile workspace provides a community-safe preview, profile visibility and moderation state, editable introduction/interests, and a visually separate private matching blueprint. It intentionally omits unsupported avatar generation, credential changes, and unapproved lifestyle fields. Community discovery renders only the Account Service allow-list, excludes blocked relationships, provides a safe detail view, and exposes no chat or contact-sharing action. Event discovery shows only the Event Service public allow-list and clearly labels configured capacity as non-authoritative.

The landing page uses minimal responsive navigation, a happy-couple hero, an image-led About section, a privacy/safety composition, a fully visible five-step journey, a live public event preview in the middle of the page, explainable preferences-to-rules-to-review matching, and structured product/trust footer navigation. The preview uses the public Event Service GraphQL query, shows up to three published events, and links each card to a public event detail route. “View more events” opens the complete public catalogue. Visitors do not need to sign in to view event summaries or details; reserving a seat still follows the authenticated booking flow. The exact venue and attendee identities remain private. Empty, loading, and retryable service-error states are provided, and no mock inventory is presented as real events. Distinct project-local imagery gives the hero, café conversation, event check-in, and event cards separate visual purposes. The registration call-to-action links to `/register`, which shows the deferred-registration state in staging.

GSAP and `@gsap/react` provide progressive entrance and scroll motion. Motion is presentation-only: the page remains complete without JavaScript-driven animation, and `prefers-reduced-motion: reduce` bypasses GSAP timelines and disables the marquee animation. Do not use motion to create pressure around consent, privacy, payment, or safety decisions.

All new visual work must follow the canonical [Midnight Chemistry base design system](../../../docs/design/README.md). The landing page now implements its semantic dark surfaces, brand gradient, 12-column rhythm, tonal elevation, responsive gutters, approved logo, and motion rules. Future changes must preserve the varied composition and must not drift back toward repeated generic cards or unsupported product claims.

## Booking and payment journey

For `AT_VENUE` events the web app reserves a confirmed seat without checkout and displays the ticket amount due at the entrance. For `BOTH` events the member selects venue or PayHere online before booking. My bookings does not query Payment for venue reservations. A confirmed venue booking is not a paid ticket. Staff collection/check-in and a payment-free production deployment remain separate work.

The member app now provides atomic seat reservation and PayHere checkout initiation on open event detail pages. Event detail loads the authenticated member's bookings and automatically reopens checkout for an existing `PENDING_PAYMENT` hold, so navigating away never forces a duplicate reservation. `/app/bookings` labels that route **Complete payment**, polls authoritative Booking and Payment state, shows pending, confirmed, failed, expired, cancelled, and review outcomes, and allows unpaid holds to be cancelled safely. Browser return parameters are never treated as payment confirmation.

Booking and payment operations are GraphQL mutations at `VITE_GRAPHQL_API_URL`; the BFF calls Booking and Payment internally.

## In-app notifications

The member header includes an authenticated notification bell, unread badge, recent-items popover, and link to the paginated `/app/notifications` history. TanStack Query polls the owner-scoped Notification API every 10 seconds. Notifications that arrive after the initial successful load appear as dismissible, reduced-motion-safe popup toasts; existing unread history does not repeatedly pop up on reload. Opening an item or using mark-read/mark-all updates server-owned read state.

The frontend never sends a recipient account ID: Notification derives ownership from the Account access-token subject forwarded by GraphQL. Real email is deliberately not represented as complete.

## Local commands

Run these commands from the repository root:

```powershell
bun install --frozen-lockfile
bun run dev:web
bun run typecheck:web
bun run test:web
bun run build:web
```

The development URL is `http://127.0.0.1:5173`; the production build is written to `frontend/apps/web/dist` and is ignored by Git.

GraphQL defaults to `http://localhost:8080/graphql`. Override it with `VITE_GRAPHQL_API_URL` (see `.env.example`). Username registration defaults on in local development and requires an explicit `VITE_REGISTRATION_ENABLED=true` in production builds. Email delivery and online checkout default off. To exercise a deferred flow locally, set the corresponding `VITE_*_ENABLED=true` in `frontend/apps/web/.env.local` and run its backend; a frontend flag is never the backend authorization gate. Restart Vite after changing `.env.local`. The gateway must allow the exact Vite origin and use TLS/secure cookies in production.

For Vercel, keep the project Root Directory at the repository root so Bun resolves workspace packages. Use `bun install --frozen-lockfile`, `bun run build:web`, and output directory `frontend/apps/web/dist`. The root `vercel.json` rewrites direct visits to client routes such as `/login`, `/events`, and `/admin` to `index.html`; TanStack Router then handles the path. For Vercel Production, set `VITE_GRAPHQL_API_URL=/graphql` and `VITE_REGISTRATION_ENABLED=true` in Project Settings, then redeploy. Ordered `vercel.json` rules proxy GraphQL and event media to the CloudFront staging gateway before the SPA fallback; the browser uses same-origin cookies. Only the exact Vercel Production origin is allowed by Account and GraphQL. See [Vercel registration runbook](../../../docs/runbooks/vercel-staging.md) and [ADR-0022](../../../docs/adr/0022-vercel-staging-same-origin-gateway.md). Rollback by disabling the Production registration flag and redeploying.

## Brand assets

Approved logo files live under `public/brand`. The supplied artwork is preserved as `matchmate-logo-source.png`; runtime navigation uses the transparent, optimized `matchmate-logo-nav.png`, and browser metadata uses `matchmate-favicon.png`. Do not replace, redraw, recolor, or repurpose these files without updating the canonical design guide and change history.

## Planned feature areas

```text
public marketing/events
auth and verification
profile + public-preview + private preferences
safe community discovery + block/report
event detail + booking hold + PayHere transition
booking/payment status
own published event pairing
structured response + consent + feedback
account privacy, sessions, deactivation
```

## Frontend rules

- Route guards improve UX but are not authorization; services enforce access.
- Never persist access/refresh tokens or private profile/payment data in unsafe browser storage without an approved security decision.
- Query caches are cleared on logout, account switch, restriction, and sensitive state changes.
- Do not render private fields received accidentally; report contract leakage and fix the API.
- Accessible keyboard, focus, labels, errors, contrast, loading, empty, pending, and failure states are required.
- Payment success is confirmed from server state, never only from browser redirect parameters.
- Do not add chat or direct contact-sharing UI without an approved product/architecture change.

## Required tests

- Route/session and role behavior.
- Form validation and server error mapping.
- Public-profile leakage snapshots.
- Booking expiry/payment pending/failure/review states.
- Member can access only own match/response/consent.
- Block/report and accessibility journeys.
- Generated-client contract compile and critical browser E2E.

Update this README, relevant handbook pages, API contracts, tests, and change history whenever behavior changes.
