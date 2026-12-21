# Notification Service

## Security email delivery

`POST /api/v1/internal/security-email` accepts a service-authenticated, short-lived verification or recovery token from Account and sends an approved plain-text link through the configured SMTP provider. It does not store the destination, token, or rendered message in Notification tables or RabbitMQ. `SECURITY_MAIL_TOKEN` is separate from the Account contact-resolution token; `SECURITY_PUBLIC_URL` defines the browser origin for links and must be HTTPS in production. With the default development sink, messages are discarded without logging tokens, so use real test SMTP settings to exercise browser verification/recovery. See `docs/runbooks/account-security.md`.

Owns versioned notification templates, idempotent delivery records, delivery attempts, retry/dead-letter state, suppression, channel/category preferences, and provider adapters. Business services remain independent of notification delivery success.

## Implementation status

Notification now reads effective Moderation state before provider send and member feed display. Suspension suppresses delivery and feed access; event exclusion suppresses event booking messages and hides those feed items. The worker retries on a Moderation outage. Migration 4 records the event UUID on new booking deliveries and permits a `SUPPRESSED` attempt outcome; the migration runner also now applies the previously present SMTP-template migration 3. Production requires `MODERATION_API_URL` and `MODERATION_SERVICE_TOKEN`. Security verification/recovery email uses its separate transient endpoint and is unaffected by ordinary notification suppression.

Suspended members also cannot mark individual feed items read; mark-all returns zero while suspension is active. Both writes fail closed if Moderation is unavailable.

The first executable vertical slice provides:

- An independently buildable Go module and OCI image.
- An independent PostgreSQL database and versioned migration.
- RabbitMQ consumption from the shared `matchmate.events` topic exchange.
- Inbox deduplication and a unique business delivery key.
- Active, versioned `en-LK` Account and Booking templates.
- Account-deactivation suppression.
- Database-backed delivery claims, leases, attempts, exponential retry scheduling, permanent-failure state, and exhausted/dead-letter state.
- A RabbitMQ dead-letter queue for malformed or oversized business events.
- A privacy-safe development sink that records successful attempts without resolving or logging email/phone destinations.
- An SMTP provider adapter for approved real email delivery. It resolves a verified recipient only at send time through a narrowly authenticated Account endpoint, requires STARTTLS, and never persists/logs the address or rendered body.
- Liveness/readiness endpoints and sanitized structured logs.
- An authenticated member-owned in-app feed with cursor pagination, unread counts, idempotent mark-read operations, and historical template-version rendering.
- A Midnight Chemistry member notification bell, recent-items popover, full history page, and polling-based popup toasts.

This is an executable in-app and SMTP email slice. Member-owned email preferences, terminal-delivery replay, sender transport preflight, and production sender-verification configuration gates are implemented. A real provider dashboard/domain verification, secret-manager configuration, approved recipient-category policy, and controlled canary evidence remain required deployment actions because they need the organization's provider account and verified domain.

## Safe initial boundary

Notification consumes only facts containing a safe recipient account ID. It does not copy email, phone, profile, payment, preference, or moderation evidence into its database or event payloads.

Supported facts:

| Routing key | Result |
|---|---|
| `account.AccountRegistered` | `account-welcome` delivery |

| `account.AccountVerified` | `account-verified` delivery |
| `account.ProfileApproved` | `profile-approved` delivery |
| `account.ProfileHidden` | `profile-hidden` delivery |
| `account.AccountDeactivated` | Suppress pending/future deliveries |
| `booking.BookingPending` | `booking-pending` delivery |
| `booking.BookingConfirmed` | `booking-confirmed` delivery |
| `booking.BookingCancelled` | `booking-cancelled` delivery |
| `booking.HoldExpired` | `booking-hold-expired` delivery |
| `booking.BookingPaymentReviewRequired` | `booking-payment-review` delivery |

ADR-0021: `AccountRegistered` version 2 is accepted for username-only members. It carries no email and `verificationState=NOT_REQUIRED`; Notification may create an in-app welcome but email delivery requires a separately verified recipient address. Version 1 remains accepted for legacy messages.

Payment facts currently omit the owning account ID. Event cancellation and Matchmaking publication can involve multiple recipients. Those facts are not subscribed to until minimum-safe recipient contracts/projections are approved.

## Processes

```text
notification-api       liveness/readiness on port 8086
notification-migrate   applies ordered service-owned migrations

The migration command requires only `NOTIFICATION_DATABASE_URL`; it does not start a delivery provider or require SMTP credentials. Staging and production must still configure a real verified sender before starting Notification API/worker processes.
notification-consumer  Account/Booking RabbitMQ inbox consumer
notification-worker    claims and delivers due records
postgres-notification  service-owned PostgreSQL on local port 5438
```

The API exposes public operational health plus a JWT-protected member feed:

```text
GET /health/live
GET /health/ready
GET /api/v1/notifications?limit=20&cursor=...
GET /api/v1/notifications/unread-count
PATCH /api/v1/notifications/{notificationId}/read
POST /api/v1/notifications/read-all
GET /api/v1/notification-preferences
PUT /api/v1/notification-preferences/{ACCOUNT|BOOKING}
```

Member endpoints validate Account-issued ES256 tokens and derive ownership only from the token subject. They never accept a caller-selected account ID, never expose delivery/provider diagnostics, and conceal another member's notification as not found. The canonical contract is `contracts/openapi/notification-v1.yaml`. There is no admin delivery-list API.

## Delivery flow

```text
Business outbox -> matchmate.events -> notification.business.v1
-> validate envelope/schema/recipient -> notification_inbox
-> select active template -> suppression/preference check
-> notification_delivery PENDING | SUPPRESSED
-> worker lease -> render allow-listed variables -> provider adapter
-> DELIVERED | RETRY_SCHEDULED | PERMANENTLY_FAILED | DEAD_LETTERED
-> append notification_delivery_attempt
```

In the same event-consumer transaction, every non-suppressed delivery receives one `notification_feed_item`. The member API joins that item to the immutable delivery/template version, renders only allow-listed variables, and returns a safe title, message, category, timestamp, and allow-listed application path. Email/provider delivery state and in-app read state are intentionally independent.

The inbox row and delivery/suppression change commit in one PostgreSQL transaction. Duplicate RabbitMQ delivery is acknowledged without creating a second delivery. External providers must accept `delivery.id` as their idempotency key because a worker can crash after provider acceptance but before local completion.

## Data ownership

Migration 1 owns:

- `notification_template`
- `notification_delivery`
- `notification_delivery_attempt`
- `notification_preference`
- `notification_suppression`
- `notification_inbox`

Migration 2 adds `notification_feed_item` and backfills existing non-suppressed development deliveries. It stores only delivery/recipient identifiers, read time, and creation time; member-visible text remains versioned in the existing template/delivery snapshot.

Key invariants:

- `business_key` is unique for one event/template/recipient outcome.
- Inbox uniqueness is `(consumer,event_id)`.
- Template version/key/locale/channel is unique.
- Only allow-listed variables may render.
- Provider errors are stored as stable sanitized codes, not raw response bodies.
- Deactivated accounts cannot receive a newly consumed delivery.
- A provider outage never rolls back Account or Booking state.

The migration is additive and has no production backfill. Rollback stops Notification processes and retains the isolated database for delivery/audit diagnosis; the down migration is for disposable development databases only.

## Development provider

`NOTIFICATION_PROVIDER=dev-sink` performs no external network call. It renders the selected template, stores a deterministic `dev-sink:<delivery-id>` provider reference, and logs only delivery/template/event metadata. It never logs message content or recipient contact information.

Configuration rejects `dev-sink` when `APP_ENV` is not `development` or `test`. This prevents an accidental production deployment that silently discards real messages.

## Configuration

| Variable | Development default | Purpose |
|---|---|---|
| `APP_ENV` | `development` | Environment safety policy |
| `NOTIFICATION_HTTP_ADDRESS` | `:8086` | Operational HTTP listener |
| `NOTIFICATION_DATABASE_URL` | Required | Notification PostgreSQL connection |
| `NOTIFICATION_RABBITMQ_URL` | Local RabbitMQ | Broker connection |
| `NOTIFICATION_EVENT_EXCHANGE` | `matchmate.events` | Source topic exchange |
| `NOTIFICATION_QUEUE` | `notification.business.v1` | Durable consumer queue |
| `NOTIFICATION_DEAD_LETTER_EXCHANGE` | `matchmate.notification.dlx` | Rejected-message exchange |
| `NOTIFICATION_DEAD_LETTER_QUEUE` | `notification.business.v1.dlq` | Operations dead-letter queue |
| `NOTIFICATION_PROVIDER` | `dev-sink` | `dev-sink` for local testing or `smtp` for real email |
| `SMTP_HOST` / `SMTP_PORT` | Empty / `587` | STARTTLS SMTP server |
| `SMTP_USERNAME` / `SMTP_PASSWORD` / `SMTP_FROM` | Empty | Provider credentials and verified sender; required for `smtp` |
| `SMTP_SENDER_VERIFIED` | `false` | Must be `true` in production only after provider-domain/sender verification and preflight |
| `NOTIFICATION_ACCOUNT_CONTACT_URL` | Required for SMTP | Narrow Account recipient-resolution endpoint |
| `INTERNAL_SERVICE_TOKEN` | Required for SMTP | Shared Account/Notification internal credential |
| `NOTIFICATION_DEFAULT_LOCALE` | `en-LK` | Template locale |
| `NOTIFICATION_PREFERENCE_CATEGORIES` | `ACCOUNT,BOOKING` | Comma-separated member-controllable email categories |
| `NOTIFICATION_MAX_ATTEMPTS` | `5` | Maximum provider attempts |
| `NOTIFICATION_POLL_INTERVAL` | `1s` | Worker polling interval |
| `NOTIFICATION_LEASE_DURATION` | `30s` | Crash-recovery delivery lease |
| `NOTIFICATION_RETRY_BASE` | `1m` | Exponential retry base |
| `NOTIFICATION_JWT_PUBLIC_KEY_PEM` | Empty | Optional static Account ES256 public key |
| `ACCOUNT_JWKS_URL` | Account JWKS URL | Account signing-key discovery |
| `JWT_ISSUER` | `matchmate-account` | Required access-token issuer |
| `JWT_AUDIENCE` | `matchmate-api` | Required access-token audience |
| `ALLOWED_ORIGINS` | Member Vite origins | Exact browser CORS allow-list |

Real provider credentials must use the deployment secret manager and must never be committed or placed in Compose defaults. See `docs/runbooks/google-email-local.md` for local Google and SMTP setup.

Before a production rollout, first verify the sender/domain in the provider dashboard, configure the secret manager, then run `/notification-provider-preflight` inside the target deployment. It checks SMTP TLS/authentication and sender-envelope acceptance without sending a message. A controlled fictional-account canary is still required to prove inbox delivery.

## Preferences and recovery

`GET /api/v1/notification-preferences` returns an authenticated member's effective `EMAIL` settings. `PUT /api/v1/notification-preferences/{ACCOUNT|BOOKING}` with `{ "emailEnabled": true|false }` persists an owner-scoped choice. Security verification and recovery mail never use this preference path. The GraphQL BFF exposes `notificationPreferences` and `updateNotificationPreference` for the member notification page.

Only the owner-service recovery command may replay a failed delivery:

```powershell
docker compose run --rm --no-deps --entrypoint /notification-delivery-replay notification-api --delivery-id <uuid> --actor <operator-id> --reason "SMTP sender was corrected" --confirm REPLAY
```

It reopens exactly one `PERMANENTLY_FAILED` or `DEAD_LETTERED` record, appends an audit record, preserves provider idempotency through the original delivery ID, and never replays a safety-suppressed delivery. See the Notification runbook before using it.

## Local development

From the repository root:

```powershell
docker compose up --build -d
docker compose ps -a
Invoke-WebRequest -UseBasicParsing -Uri "http://localhost:8086/health/ready"
docker compose logs --tail 100 notification-consumer notification-worker
```

`notification-migrate` should show `Exited (0)`. The API, consumer, worker, and PostgreSQL container should show `Up`.

Run service checks:

```powershell
go -C services/notification-service test ./...
go -C services/notification-service vet ./...
```

Run the disposable PostgreSQL component test against the local Notification database:

```powershell
$env:NOTIFICATION_TEST_DATABASE_URL = "postgres://matchmate:matchmate@localhost:5438/matchmate_notification?sslmode=disable"
go -C services/notification-service test ./internal/store/postgres -count=1
Remove-Item Env:NOTIFICATION_TEST_DATABASE_URL
```

The test creates and removes only its own randomly named schema.

Browser verification:

1. Run `bun run dev` and sign in at `http://localhost:5173/login`.
2. Use the bell in the member header or open `/app/notifications`.
3. Create/cancel a booking in another tab while the member page remains open.
4. Within about 10 seconds, the unread badge and privacy-safe popup toast should appear.
5. Opening the item or using the read controls must update only that signed-in member's feed.

The frontend reads notifications through `VITE_GRAPHQL_API_URL`, which defaults to `http://localhost:8080/graphql`. The GraphQL gateway calls this service internally.

## Required production follow-up

- Approve email/SMS/push and legally required versus suppressible categories, including the production `NOTIFICATION_PREFERENCE_CATEGORIES` selection.
- Store provider webhook/bounce complaints through a reviewed minimum-data contract and convert them to suppression where policy requires.
- Record real provider domain verification and controlled canary delivery evidence in deployment records.
- Add Event/Payment/Matchmaking/Moderation recipient projections/contracts.
- Add broker retry topology, dashboards, metrics, traces, alerts, and provider outage runbook evidence.
- Add real PostgreSQL/RabbitMQ component and failure tests to required CI.
- Define retention/deletion periods and backup/restore evidence.
- Add production real-time delivery only if polling no longer meets the approved experience/SLO; WebSocket/SSE is not required by the current slice.

Update this README, AsyncAPI, architecture/data/testing/security guides, Compose/runbooks, and pull-request before/after summary whenever behavior changes.
