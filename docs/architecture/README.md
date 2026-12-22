# MatchMate System Architecture

[ADR 0023](../adr/0023-disposable-staging.md) defines the disposable training environment. The read-only catalog is bundled public content. A fresh initialization uses per-service database identities and shared scalar IDs, before opening public traffic.

For the current runtime and release diagrams, see the [deployment walkthrough](../deployment/README.md). Earlier phase paragraphs below are historical and do not establish current resource counts.

Authentication update (ADR-0021): Account owns private unique usernames. New members register with username/password, adult DOB, nickname, and consent; they have no email and no email verification claim (`NOT_REQUIRED`). The audited private administrator uses `admin` and an operator-held password at the shared `/login`; Account currently does not enforce TOTP. Legacy email login remains accepted. Google signup is paused. Staging registration is open after image promotion and verified gateway/frontend gate changes. The owner chose no password recovery for username-only accounts in the initial release; support cannot reset credentials based only on a claimed username.

Current infrastructure follows ADR-0020. The non-HA rebuild has one Spot worker zone, one NAT gateway, Spot Jenkins and private Single-AZ RDS. Account, Moderation, Event, Booking, Matchmaking and GraphQL, RabbitMQ and private infrastructure monitoring are deployed. CloudFront serves the unified frontend from private S3 and forwards API calls through its VPC origin and private ALB. GitHub OIDC/SSM queues cloud Jenkins; reviewed image digests are promoted through Argo CD. Payment and SMTP are deferred. Username signup is enabled on CloudFront; the additional Vercel Production frontend proxies GraphQL through CloudFront and requires its own build variables and exact origin allowlist (ADR-0022). Former data was deleted. Consult the Spot rebuild runbook for verification status. Earlier infrastructure phase records in the next two paragraphs are historical, not the current deployment inventory.

Staging Argo CD v3.6.4 has a restricted root/check bootstrap tracking reviewed `main` commits. Phase 6 adds a separate AppProject and child Application for a single private, persistent RabbitMQ broker. Terraform owns EBS CSI, Pod Identity IAM, and CNI network-policy support; Argo owns the broker manifests with self-healing and no automatic pruning. A trusted operator bootstrapped credentials outside Git and Terraform state. Durable messages survived repeated pod restarts and an isolated encrypted EBS snapshot restore; private-ingress policy was tested from denied and allowed namespaces. The design has no zone failover or automated backup; MatchMate application services remain undeployed. See [ADR-0016](../adr/0016-staging-gitops-bootstrap.md), [ADR-0017](../adr/0017-staging-rabbitmq-persistence.md), and [broker operations](../runbooks/rabbitmq-staging.md).

Staging has a private Single-AZ PostgreSQL instance in the existing two-zone VPC. Seven services have separate logical databases and application/migration roles; the shared instance is a staging operational compromise and does not change data ownership. It has no zone failover. See [ADR-0015](../adr/0015-staging-single-az-postgres.md) and the [RDS runbook](../runbooks/rds-staging.md). Workload deployment remains a separate gate.

## Account security lifecycle

Account owns one-time verification/recovery tokens, password and session revocation, administrator TOTP, and per-account security rate windows. Notification accepts transient security-message requests from Account over a separate internal token and delivers through SMTP; raw links are never RabbitMQ facts. GraphQL exposes the matching browser mutations. Account migration 2 revokes pre-MFA administrator sessions. Account deletion pseudonymizes email and erases Account-owned profile/credential data while retaining stable IDs for unresolved cross-service retention; see [ADR-0003](../adr/0003-account-security-lifecycle.md).

Event media is an optional, Event-owned draft attachment. The administrator uploads through an authenticated GraphQL mutation; Event validates/re-encodes it and stores one bounded JPEG. Public pages fetch bytes through the gateway's narrow media GET only after publication. `imageVersion` keeps bytes out of catalogue GraphQL queries. This exception to GraphQL-only browser traffic is documented in [ADR-0002](../adr/0002-event-image-storage.md).

Publication is an administrator-only safety boundary. The browser gathers `event-publication-v1` confirmations for image rights, prohibited-content review, and the event safety plan; GraphQL and Event Service both enforce administrator access, and Event persists approver/time/version before emitting `EventPublished`. Restricted evidence and venue contacts are not copied into Event facts or public DTOs. See [ADR-0007](../adr/0007-event-publication-approval.md).

## Current event payment-choice slice

The administrator sets `ONLINE`, `AT_VENUE`, or `BOTH` on a draft event. Event owns this policy; Booking validates the member's `ONLINE`/`AT_VENUE` choice against Event and snapshots it with price/currency. Online booking follows the existing expiring hold → PayHere callback → confirmed-seat path. Venue booking commits a confirmed seat immediately under the same atomic capacity constraint and emits `BookingConfirmed`; payment is **due at the entrance**. Staff can record cash or external card collection, then check in an eligible confirmed booking. That record is not PayHere settlement. Confirmed venue reservations cannot be cancelled. See [ADR-0001](../adr/0001-event-payment-choice.md) and [ADR-0006](../adr/0006-venue-collection-and-checkin.md). Production separation of Payment/Matchmaking services is still an open deployment task.

This is the canonical architecture description for MatchMate. It must remain synchronized with implementation, OpenAPI, AsyncAPI, service READMEs, ADRs, migrations, tests, and runbooks.

## 1. Product purpose

MatchMate is a privacy-first, community-driven blind-dating platform for Sri Lanka, initially focused on Colombo. Its purpose is to move relationship-minded adults from safe online discovery to curated real-world interaction instead of prolonged chatting or swiping.

The platform supports verified member registration, limited-identity community profiles, private matching preferences, curated ticketed events, explainable rule-based pairings, protected administrator controls, structured responses, consent, feedback, blocking, reporting, moderation, and audit. The MVP provides no direct member chat and uses no machine learning.

## 2. Requirement and decision labels

- **DECISION:** approved architecture target that implementation must follow.
- **ASSUMPTION:** temporary input requiring validation.
- **OPEN QUESTION:** unresolved decision requiring an owner.

Important open questions include exact age policy, verification method, gender/group inclusion policy, cancellation/refund windows, reveal behavior, event round format, data retention, production infrastructure, and notification channels. Agents must not silently convert an open question into a permanent decision.

## 3. User roles

| Role | Capabilities |
|---|---|
| Visitor | Public marketing and permitted event summaries; no community profiles |
| Member | Account/profile/preferences, safe discovery, bookings, own matches/responses, feedback, block/report |
| Organizer | Assigned existing-event lifecycle and attendance operations; no event creation or matchmaking-run access |
| Moderator | Reports/content, safety actions, profile hiding, restrictions, suspension, appeals |
| Support/Finance | Constrained support and reconciliation without broad profile access |
| Administrator | Event creation, matching runs/overrides/locks/publication, roles, configuration, rulesets, audit access, emergency controls |
| Service account | Machine identity with only required integration scopes |

Possession of a role never bypasses ownership, event scope, resource state, or privacy policy. Other services may retain domain-specific audit requirements; Event does not store a separate audit history.

## 4. Data visibility model

| Classification | Examples | Member visibility | Owner/control |
|---|---|---|---|
| Private account PII | Legal name, email, phone, DOB, credentials, verification evidence | Never | Account; encrypted/restricted |
| Community profile | Nickname, approved age/age band, permitted gender, broad city, bio, interests, approved photos | Eligible authenticated members | Account allow-list and visibility policy |
| Private matching inputs | Partner preference, age range, intention, deal-breakers, lifestyle answers | Not public | Account source; Matchmaking snapshots |
| Event operations | Booking, attendance, participant code, operational notes | Restricted | Booking/Event and event-scoped organizer access |
| Payment metadata | Order, amount, currency, callback fingerprint, status, refund/reconciliation | Never | Payment and finance/support scopes |
| Safety data | Reports, evidence, moderator notes, enforcement, appeals | Never | Moderation and restricted audit access |

Public/community responses must use explicit field allow-lists. Never serialize internal account objects directly.

## 5. Complete member journey

```text
Discover -> register/consent -> verify -> complete safe profile
-> supply private preferences/questionnaire -> moderation/approval
-> community discovery -> discover event -> choose allowed payment method
-> [online: time-limited hold -> verified PayHere completion -> confirmed booking]
   OR [venue: confirmed seat immediately -> ticket payment due at entrance]
-> eligible matching pool when enabled and policy permits
-> deterministic matching run -> administrator review/override/lock
-> policy-limited pairing information -> attend event
-> structured continue/switch/interest response
-> consent-controlled reveal -> feedback/report/safety follow-up
```

At each sensitive step, revalidate account status, blocks, reports, event eligibility, and current state.

## 6. Logical architecture

```text
Unified role-aware Web (`/app/*`, `/admin/*`)
                         |
      +-- WAF / Load Balancer / GraphQL BFF --+
                           |
  +----------+---------+----------+---------+---------+----------+
  |          |         |          |         |         |          |
Account    Event    Matchmaking  Booking   Payment  Moderation  Notification
/Profile     |         |          |         |         |          |
  +----------+---------+----------+---------+---------+----------+
                           |
                       RabbitMQ

Each service -> independently owned PostgreSQL database
Optional safe read cache -> Redis
Approved profile media -> private object storage
Payment provider -> PayHere over TLS
Telemetry -> centralized logs, metrics, and traces
```

## 7. Technology decisions

| Area | Target |
|---|---|
| Frontend | React, TypeScript, TanStack Router/Query/Form/Table as needed, Zod, accessible design system |
| Frontend tooling | Bun package manager and script runner; Vite development server and production bundler |
| Backend | Go; prefer `net/http` or `chi`, `pgx`, and `sqlc` unless an ADR changes it |
| Persistence | PostgreSQL database/user per service; PostGIS for approved geographic discovery |
| Messaging | RabbitMQ, durable queues, retry/DLQ, transactional outbox/inbox, AsyncAPI |
| Browser API | Schema-first GraphQL through `/graphql`; SDL is authoritative and queries have bounded complexity |
| Service API | REST/JSON through canonical `/api/v1`; OpenAPI remains authoritative for internal service contracts |
| Payment | PayHere adapter isolated in Payment Service |
| Containers | OCI/Docker; Docker Compose for local integration |
| Delivery | GitHub Actions, independent images, path-aware CI, staged deployment |
| Observability | OpenTelemetry plus selected logs, metrics, traces, dashboards, alerts |

## 8. Service boundaries

### GraphQL Gateway / BFF

Owns the browser-facing schema, request IDs, coarse authentication/role checks, CORS, request-size and query-complexity limits, and orchestration of narrow service calls. It owns no business data, has no database, and cannot replace service authorization. Domain services keep their REST contracts and independently validate identity, ownership, state, and role.

### Account/Profile Service

Owns identity, credentials, verification, roles, sessions, lifecycle, community profile, visibility, private source preferences, blocks, and profile moderation status. It does not own bookings, payments, capacity, pairings, or safety-case evidence.

### Event Service

Owns event catalog/lifecycle, organizer assignment, venue, schedule, price, registration window, configured capacity/policy, and discovery. It owns configured limits but not consumed capacity. The Event service does not store a separate audit history; its outbox remains for cross-service event delivery.

### Booking Service

Owns ticket holds, bookings, consumed capacity, allocation categories where approved, expiry, cancellation, attendance, and check-in. It is authoritative for confirmed event participation and stores the immutable price/currency snapshot.

The first executable slice implements Event-derived immutable pricing, atomic capacity holds, owner-authorized Payment snapshots, expiry, Payment completion inbox consumption, late-payment review, and outbox publication. Cancellation, waitlist, attendance, and full policy integration remain incomplete.

### Payment Service

Owns PayHere initiation, provider orders, state, callback fingerprints, verification, reconciliation, and payment audit. The current policy offers no refunds. It never trusts client amount/currency and never allocates capacity.

The executable slice implements initiation, callback verification/replay evidence, member status, Booking completion consumption, audit, transactional outbox and publisher-confirmed RabbitMQ relay. It now rejects invalid callbacks before state change, serializes booking checkout initiation, flags contradictory signed results for manual review, and exposes an administrator-only, read-only reconciliation queue. The scheduled worker opens pending-result items after 30 minutes. The approved product direction is no automatic refunds; provider retrieval/automatic resolution and production PayHere evidence remain incomplete. Review items require finance investigation, including late success and chargebacks.

### Matchmaking Service

Owns participant snapshots, eligibility, component scores, weighted total, optimizer, runs, suggestions, administrator overrides, locks, responses, reveal consent, and feedback. It does not own source profiles or booking/payment state.

The current executable prototype uses Matchmaking-owned deterministic fixtures to simulate future consumed Account/Event/Booking/Moderation facts. It validates Account-issued ES256 tokens, stores data in its independent PostgreSQL database, and exposes an administrator-only run lifecycle plus participant-scoped published results. Production integration will replace fixture projection writes with inbox-deduplicated events without changing ownership.

### Notification Service

Owns templates, delivery requests/attempts, provider results, retries, suppression, and channel preferences. It normally consumes facts outside the critical transaction path.

The executable slice consumes minimum-safe Account and Booking facts containing a recipient account ID, deduplicates each fact in a service-owned PostgreSQL inbox, selects versioned `en-LK` templates, applies account suppression/preferences, and records leased delivery attempts with retry/dead-letter state. Each non-suppressed delivery also creates an independently readable member-feed item. The JWT-protected API derives ownership from the Account token subject and exposes only rendered safe template text, category, time, read state, and an allow-listed application path. Local development uses a no-contact provider sink. Production email/SMS/push delivery is disabled until channel policy, an approved provider, credentials, and a constrained authenticated Account contact-resolution contract are accepted; destinations are not added to RabbitMQ facts.

### Moderation/Safety Service

Owns reports, cases, evidence references, risk classification, enforcement, appeals, and restricted audit. It may start as an isolated module, but the boundary must permit later extraction.

Moderation owns PostgreSQL-backed reports/cases/reference-only evidence/actions/appeals/audit, validates Account ES256 tokens, exposes owner-safe action IDs and moderator/admin operations, expires due actions, and publishes minimum-safe facts through a transactional outbox. It never reads another service database. Account, Booking, Matchmaking, and Notification use an authenticated, uncached safety REST read for immediate decisions; see [ADR-0005](../adr/0005-authoritative-moderation-safety-reads.md). A suspension limits password sign-in to an appeal-only role. The GraphQL gateway forwards owner action listing and appeal submission; the browser renders a restricted `/appeal` route. Restriction checks are repeated near critical writes. Cross-service atomic admission, paid-booking resolution, moderator browser UI, and production load/outage evidence remain open.

## 9. Communication model

The browser uses GraphQL queries and mutations when an immediate result is required. The GraphQL BFF maps those operations to narrow synchronous REST calls owned by the domain services. Avoid long synchronous chains and N+1 resolver calls. Use RabbitMQ for completed facts, projections, notifications, matching-pool updates, deactivation propagation, and payment-to-booking confirmation.

GraphQL is a client-contract and aggregation decision, not a capacity strategy. Supporting 10,000+ registered users still requires cursor pagination, bounded selections, query complexity/depth controls, rate limits, stateless gateway replicas, service connection pools, indexed PostgreSQL access, load tests, and horizontal scaling based on observed traffic.

Canonical event envelope:

```json
{
  "eventId": "01J...",
  "eventType": "PaymentCompleted",
  "schemaVersion": 1,
  "occurredAt": "2026-08-27T10:30:00Z",
  "aggregateId": "payment-id",
  "correlationId": "request-id",
  "causationId": "provider-callback-id",
  "actorId": "system:payhere",
  "payload": {}
}
```

Producers persist business state and outbox in one transaction. Consumers persist inbox deduplication and their business update in one transaction. Duplicate delivery is normal and safe.

## 10. Core API map

The browser calls one endpoint, `POST /graphql`. Representative operations are `login`, `me`, `events`, `bookings`, `initiatePayment`, `notifications`, `managedEvents`, and the administrator-only matching-run mutations. The gateway caps request bytes, query depth, complexity, and browser list size before forwarding requests; each owner service independently repeats pagination and object authorization. The complete contract is `services/graphql-gateway/graph/schema.graphqls`.

The following REST map remains the internal service contract used by the GraphQL BFF and non-browser integrations.

OpenAPI becomes authoritative when specifications exist.

| Method | Endpoint | Owner | Purpose |
|---|---|---|---|
| POST | `/api/v1/auth/register` | Account | Register |
| POST | `/api/v1/auth/login` | Account | Access and rotating refresh session |
| POST | `/api/v1/auth/refresh` | Account | Rotate tokens/session |
| GET/PATCH | `/api/v1/users/me` | Account | Self account/profile |
| PUT | `/api/v1/users/me/preferences` | Account | Private preferences |
| GET | `/api/v1/community/profiles` | Account | Safe discovery |
| POST | `/api/v1/blocks` | Account | Block member |
| GET/POST | `/api/v1/events` | Event | Discover/create events |
| GET/PATCH | `/api/v1/events/{eventId}` | Event | Read/update event |
| POST | `/api/v1/bookings` | Booking | Create online hold or confirmed venue reservation |
| GET | `/api/v1/bookings/{bookingId}` | Booking | Read authorized booking |
| POST | `/api/v1/bookings/{bookingId}/cancel` | Booking | Cancel an unpaid online hold only |
| POST | `/api/v1/admin/bookings/{bookingId}/venue-collection` | Booking | Record administrator venue collection |
| POST | `/api/v1/admin/bookings/{bookingId}/check-in` | Booking | Check in eligible confirmed booking |
| POST | `/api/v1/payments/initiate` | Payment | Start PayHere from booking ID |
| POST | `/api/v1/payments/payhere/callback` | Payment | Provider callback |
| GET/POST | `/api/v1/events/{eventId}/matching-runs` | Matchmaking | List/generate runs |
| POST | `/api/v1/matching-runs/{runId}/lock` | Matchmaking | Lock reviewed run |
| POST | `/api/v1/matches/{matchId}/response` | Matchmaking | Structured response |
| POST | `/api/v1/matches/{matchId}/reveal-consent` | Matchmaking | Record consent |
| GET | `/api/v1/notifications` | Notification | List own in-app notifications |
| PATCH | `/api/v1/notifications/{notificationId}/read` | Notification | Mark an owned notification read |
| POST | `/api/v1/notifications/read-all` | Notification | Mark all own notifications read |
| GET | `/api/v1/notification-preferences` | Notification | List own allowed email-category preferences |
| PUT | `/api/v1/notification-preferences/{category}` | Notification | Update one own allowed email-category preference |
| POST | `/api/v1/reports` | Moderation | Report behavior/content |

Self-service uses authenticated subject identity. Caller-provided account IDs are not trusted.

## 11. Event catalog

| Event | Producer | Principal consumers |
|---|---|---|
| `AccountRegistered` | Account | Notification |
| `ProfileApproved` / `ProfileHidden` | Account/Moderation | Matchmaking, Notification |
| `AccountDeactivated` / `AccountRestricted` | Account/Moderation | Booking, Matchmaking, Notification |
| `EventCreated` / `EventUpdated` / `EventCancelled` | Event | Booking, Matchmaking, Notification |
| `EventCapacityChanged` | Event | Booking |
| `BookingPending` | Booking | Payment, Notification |
| `BookingConfirmed` | Booking | Matchmaking, Event projection, Notification |
| `BookingCancelled` / `HoldExpired` | Booking | Payment, Matchmaking, Event projection, Notification |
| `PaymentInitiated` / `PaymentCompleted` / `PaymentFailed` | Payment | Booking, Notification |
| `PairingsGenerated` / `PairingsLocked` | Matchmaking | Notification, audit/projection |
| `MatchResponseRecorded` / `RevealConsentGranted` | Matchmaking | Notification, analytics, moderation as needed |
| `ReportCreated` / `ModerationActionApplied` | Moderation | Account, Matchmaking, Notification |

Events contain only minimum identifiers and safe fields. Notification currently binds only supported Account/Booking routing keys with a safe recipient account ID; Event/Payment/Matchmaking/Moderation recipient expansion requires an explicit minimum-safe contract or projection.

## 12. State models

```text
Event: DRAFT -> PUBLISHED -> REGISTRATION_OPEN -> REGISTRATION_CLOSED
       -> MATCHING -> ONGOING -> COMPLETED; approved states -> CANCELLED

Booking: PENDING_PAYMENT -> CONFIRMED | EXPIRED | CANCELLED
         CONFIRMED -> CANCELLED; mismatch/late success -> PAYMENT_REVIEW

Payment: PENDING -> COMPLETED | FAILED
         COMPLETED -> REFUND_PENDING -> REFUNDED; mismatch -> REVIEW

Matching run: DRAFT -> GENERATED -> UNDER_REVIEW -> LOCKED -> PUBLISHED
              rerun creates a new immutable version

Moderation: OPEN -> TRIAGED -> INVESTIGATING -> ACTIONED | DISMISSED
            ACTIONED -> APPEALED -> UPHELD | REVERSED
```

## 13. Booking and PayHere flow

For `AT_VENUE`, Booking checks the Event option, uses the same atomic capacity guard, writes a confirmed booking with immutable price/method snapshot and a `BookingConfirmed` outbox fact in one transaction. No PayHere order or expiring hold is created. This is **not** a paid ticket. The flow below applies only to `ONLINE` bookings.

```text
Member -> Booking: create hold with Idempotency-Key
Booking: validate policy and atomically reserve capacity
Booking: persist PENDING_PAYMENT + immutable price snapshot + outbox
Booking -> RabbitMQ: BookingPending
Member -> Payment: initiate with bookingId only
Payment: verify eligibility; create unique PayHere order/hash
PayHere -> Payment: callback
Payment: verify signature, merchant, order, amount, currency, state, replay
Payment: persist callback + COMPLETED + outbox atomically
Payment -> RabbitMQ: PaymentCompleted
Booking: deduplicate and transition to CONFIRMED
Booking -> RabbitMQ: BookingConfirmed
Matchmaking: update eligible participant projection
```

Failure rules:

- Duplicate callback is acknowledged without repeated transition/event.
- Broker outage leaves state and outbox committed for later relay.
- Provider timeout remains pending and is reconciled; never assume failure.
- Late success after expiry enters payment review/refund policy.
- Last-seat contention is resolved by one atomic Booking allocation decision.

## 14. Matchmaking summary

The complete specification is [`../matchmaking/README.md`](../matchmaking/README.md).

```text
Confirmed participants -> hard filters -> component scores -> weighted total
-> event-wide optimizer -> administrator review/override -> immutable lock
-> responses -> consent-controlled reveal -> feedback
```

The engine is deterministic, versioned, reproducible, explainable, and contains no ML or inferred sensitive traits.

## 15. Data and consistency

See [`../data/README.md`](../data/README.md). Strong consistency is required inside the owner for credentials/sessions/restrictions, capacity/booking, payment verification/state, pairing locks/responses, and moderation actions. Eventual consistency is acceptable for discovery projections, notifications, dashboards, analytics, and non-authoritative availability. Critical commands revalidate against the owner.

## 16. Authentication and authorization

- Account signs short-lived RS256/ES256 access tokens and publishes JWKs.
- Refresh sessions rotate, are revocable, and detect reuse.
- Claims include `sub`, roles/scopes, token version, issuer/audience, issue/expiry times, and no unnecessary PII.
- Gateway applies coarse policy; services enforce ownership, role, event scope, state, and domain constraints.
- Admin/service access uses explicit scopes and audit.
- Deactivation revokes sessions first, publishes the fact, then follows retention-aware anonymization/deletion.

## 17. Privacy, moderation, and safety

- Validate/scan profile text and media; quarantine contact information or unsafe content.
- Provide block/report from profile and match surfaces.
- A block applies to discovery, eligibility, pairing, reveal, and relevant notifications.
- Notification APIs derive the recipient from the authenticated subject, conceal other-member item identifiers, and never expose provider destinations, delivery errors, private preferences, or moderation evidence.
- Production SMTP requires provider-side sender/domain verification, an explicit sender-verification deployment attestation, no-send STARTTLS/auth/sender-envelope preflight, and a controlled fictional-account canary. Terminal provider failures recover only through Notification's audited targeted replay command; raw broker replay is not delivery recovery.
- Moderators can hide profiles, suspend accounts, exclude participation, invalidate unpublished pairings, and prevent reveal.
- Reporter identity is not shown to the reported member.
- Admin/organizer actions store actor, target, reason, prior/new state, time, and correlation ID.
- Event emergency, venue, check-in, and escalation policy must be approved before launch.

## 18. Observability and planning SLOs

Services emit sanitized structured logs, rate/error/latency/saturation metrics, database and broker signals, domain metrics, and OpenTelemetry traces. Domain-specific business audit records remain in services that require them; Event does not retain a separate audit history.

Planning targets requiring approval:

- Public API availability 99.9% monthly.
- Discovery p95 below 300 ms.
- Booking command p95 below 500 ms excluding payment UI.
- Callback validation/persistence p95 below 2 seconds.
- Payment-completed to booking-confirmed p95 below 10 seconds.
- RPO at most 5 minutes and RTO at most 30 minutes.

## 19. Deployment topology

```text
Internet -> DNS/CDN(optional) -> WAF/load balancer -> API Gateway x2+
-> independently scaled stateless apps/services
-> isolated managed PostgreSQL databases/users
-> managed RabbitMQ, optional Redis, private object storage
-> secret manager and centralized telemetry -> PayHere over TLS
```

Local development uses Docker Compose. Production may begin on a managed container service or well-operated VMs. Kubernetes is optional and requires an ADR based on real operational need.

The applied AWS staging VPC has two public and two private subnets across zones. EKS 1.36 runs two Ready private managed workers across those zones, with one NAT gateway per zone, a restricted public/private Kubernetes API, encrypted worker roots, and control-plane logs. Private Single-AZ RDS and a restricted Argo CD GitOps bootstrap are also applied. MatchMate workloads, broker, ingress/TLS, workload secret access, and production readiness remain separate work. See [ADR-0009](../adr/0009-staging-network-lab.md), [ADR-0014](../adr/0014-staging-eks-foundation.md), [ADR-0015](../adr/0015-staging-single-az-postgres.md), [ADR-0016](../adr/0016-staging-gitops-bootstrap.md), and the [EKS runbook](../runbooks/eks-staging.md).

The staging image registry is deployed through Terraform. It has one private ECR repository per Go service and GraphQL gateway image, immutable tags, AES-256 encryption, and untagged-image cleanup after 14 days. The shared regional registry scanning rule uses Basic scan on push only for `matchmate/staging/*`. The Jenkinsfile publishes eight `sha-<commit>-b<build>` images after its test stages. Following a first tagged OCI index that Basic Scanning could not scan, Jenkins now exports single-platform `linux/amd64` manifests without embedded attestations. Build #13 published all eight tags and each completed ECR Basic scanning with zero reported findings. This preserves scanner compatibility but requires separate provenance/SBOM work before production. The pipeline does not deploy workloads; see [ADR-0010](../adr/0010-staging-ecr-registry.md) and the [publishing runbook](../runbooks/jenkins-ecr-publishing.md).

The AWS staging learning lab uses one `m7i-flex.large` EC2 for the Jenkins controller and a local Linux build agent. The controller has zero built-in executors, no inbound security-group rules, SSM-only IAM authority, and a loopback Jenkins UI on port 18088. A separate Unix account connects through loopback SSH on port 22 with a pinned host key and one `linux-amd64-docker` executor. Docker group access makes builds root-equivalent on the shared host: run only trusted reviewed code, without production deployment secrets. The Linux validation pipeline follows `gehan` and has no ECR stage; the Windows job remains the staging ECR publisher for trusted `main`. The pre-resize encrypted snapshot and older application startup restore drill are verified. Scheduled backups and a replacement EC2 boot drill remain production gates. See [ADR-0013](../adr/0013-single-host-jenkins-lab.md) and the [single-host runbook](../runbooks/jenkins-single-host.md).

## 20. Scalability, recovery, and architecture evolution

- Scale discovery, booking, callbacks, matching workers, and notifications independently.
- Use stateless APIs, bounded database pools/workers, timeouts, transient retries with jitter, circuit breakers, and bulkheads.
- Never use Redis as authority for capacity, payment, restriction, or pairing lock.
- Every queue has retry, DLQ, replay, retention, dashboard, alert, and owner definitions.
- Back up every database independently, support point-in-time recovery, and perform quarterly restore drills.
- Before changing ownership, consistency, security, communication, deployment, or major technology: add an ADR, define compatibility/migration, update canonical docs/contracts/tests, record before/after, then implement.
