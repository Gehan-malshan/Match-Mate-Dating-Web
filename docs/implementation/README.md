# MatchMate Implementation Guide

Current authentication rollout: Account migration 3 and the username-enabled Account/GraphQL images have been promoted. Public signup is enabled on CloudFront and the Vercel production frontend after the same-origin GraphQL proxy and exact origin allowlists were verified. Email delivery, Google signup, and online payments remain closed. The owner chose no password recovery for username-only members in the initial release; support may receive a request but cannot reset credentials without an approved identity check.

The non-HA Spot rebuild under ADR-0020 has deployed six backend slices, RabbitMQ, the unified public HTTPS frontend and private monitoring. Public member signup is now enabled. The private owner administrator exists; MFA confirmation is no longer required under ADR-0021. Payment, SMTP, and complete production readiness remain gated. Follow the Spot rebuild runbook for current evidence and owner actions. Infrastructure phase descriptions in the following three paragraphs record the prior environment and do not establish current restore-test evidence.

AWS staging Phase 07 verified five private service deployments before the EKS and NAT infrastructure was retired on 2026-12-10. Workload manifests and ECR images are retained. RDS, secrets, the stopped Jenkins controller, and the RabbitMQ disk remain in AWS. See the [prior rollout evidence](../runbooks/staging-workload-rollout.md) and [recovery procedure](../runbooks/eks-staging.md#retirement-procedure-only-when-approved). This infrastructure sequence differs from the product Phase 7 below.

Staging GitOps Phases 4 to 6 established Argo CD, EBS CSI, Pod Identity, network policy support, and a private persistent RabbitMQ broker. Broker verification covered durable messages, dead-letter routing, requeue redelivery, pod restart, private ingress and an isolated encrypted snapshot restore. Ingress, automated backups and full end-to-end deployment checks remain pending. See the [broker runbook](../runbooks/rabbitmq-staging.md) and [ADR-0017](../adr/0017-staging-rabbitmq-persistence.md).

Staging database phase: Terraform has provisioned private Single-AZ RDS PostgreSQL and isolated subnets under AWS Free Plan. Seven logical databases, distinct application/migration roles and Secrets Manager credentials exist; migrations and cross-database denial are verified. An encrypted snapshot was restored into a private instance in the other zone, and all seven schemas were verified there. Workload-scoped secret access remains a deployment gate. See [ADR-0015](../adr/0015-staging-single-az-postgres.md) and [RDS operations](../runbooks/rds-staging.md). No application workload is deployed by this phase.

The Account hardening slice adds verification/recovery delivery, administrator TOTP, durable security rate windows, JWT overlap rotation, and Account-owned deletion minimization. Migration 2 and selected concurrency/transition tests passed against a disposable PostgreSQL 17 instance. It remains **in progress** until real SMTP, browser, multi-replica, and cross-service privacy tests pass and the retention/MFA recovery policies are approved. See ADR-0003 and `docs/runbooks/account-security.md`.

Event deletion (before → after): Cancellation previously left a cancelled card in the only admin event list, with no way to remove it. Now administrators can Delete a cancelled or draft event into a recoverable archive and use Show deleted → Restore. Published/open events require cancellation before Delete. Booking references remain intact; restoring visibility never reverses cancellation. Event audit history is not retained.

Admin registrations navigation (before → after): Previously an administrator had to open a single event card and could only see that event's booking page. Now the sidebar has a dedicated Registrations section with a bounded newest-first feed across all events, an event filter, and per-event deep links from cards. Booking remains the source of booking, venue collection, and check-in state; Account alone supplies nickname/email through an admin-only lookup.

Event image slice: Admin chooses an optional photo in draft creation/editing; browser prepares a bounded JPEG, Event stores a validated, metadata-stripped copy, and public pages show it only after publication. Saving and image upload are separate calls; an upload error leaves the draft intact for retry. The versioned rights/moderation/safety procedure and browser E2E are implemented; edge abuse controls and organization-specific legal/safety owner sign-off remain deployment gates. See [ADR-0002](../adr/0002-event-image-storage.md) and [ADR-0007](../adr/0007-event-publication-approval.md).

Current payment-choice slice: Event draft editor supports venue, online, or both; Booking validates and snapshots the choice, and venue reservations consume confirmed capacity without PayHere. The member UI shows payment due at entrance. Staff can record collection and check-in in the admin registrations table; confirmed venue reservations have no cancellation option. Before a payment-free production launch, still implement a separate deployment topology/feature gates, real PostgreSQL capacity and browser E2E evidence, external terminal/cash reconciliation policy, and privacy/security operational checks. See [ADR-0001](../adr/0001-event-payment-choice.md) and [ADR-0006](../adr/0006-venue-collection-and-checkin.md).

Event production review (before → after): Publication previously depended on administrator access without a recorded rights, content, or safety decision, and lifecycle coverage stopped at API/component tests. Publishing now requires the `event-publication-v1` rights, moderation, and event-safety confirmations, retains the approver/time/version in Event data, and runs a Playwright browser journey for create, image upload, publish, cancel, delete/restore, and registrations. See [ADR-0007](../adr/0007-event-publication-approval.md).

Notification production readiness (before → after): Notification supported an SMTP adapter and in-app feed, but production had no sender-verification startup gate, members had no preference surface, and terminal provider failures had no owner-audited recovery. Production SMTP now requires `SMTP_SENDER_VERIFIED=true` after external provider verification, includes a no-send sender preflight, exposes owner-scoped email preferences through REST/GraphQL/member UI, and uses migration 5 plus a targeted audited replay command for terminal deliveries. Provider dashboard verification, secret-manager configuration, category-policy approval, and controlled canary evidence remain deployment-owned actions. See [ADR-0008](../adr/0008-notification-email-provider-readiness.md).

GraphQL request safety (before → after): The gateway had a fixed complexity limit but accepted large or deeply nested operations and forwarded caller-selected large pages. It now rejects oversized/deep POST operations and clamps browser list pages to 50 while owner services continue enforcing their own limits and object authorization. Browser journey, accessibility, error-state, and session suites remain required coverage for every critical route.

This guide defines the required development sequence, dependencies, deliverables, and completion criteria. It prevents separate agents or teams from building incompatible services in isolation.

## 1. Delivery strategy

Build vertical, demonstrable slices. A phase is not complete because backend handlers exist; it is complete when domain logic, persistence, contracts, frontend/admin behavior, events, tests, security, observability, and documentation work together.

Do not implement all databases first, all APIs second, and all frontend screens last. Complete a narrow end-to-end journey, then expand.

## 2. Global implementation rules

- Read `AGENTS.md` and canonical docs before work.
- Freeze the affected OpenAPI/AsyncAPI behavior before integrating multiple components.
- Keep one owner for every invariant and table.
- Use feature branches and focused pull requests.
- Make schema changes through service-owned migrations.
- Add idempotency and audit when the command is introduced, not after launch.
- Implement authorization in the owner service even if the gateway also checks it.
- Add telemetry and operational error states as part of the feature.
- Update before/after change documentation in the same pull request.

## 3. Dependency order

```text
Product decisions + contracts + platform conventions
                 |
          Account/Profile
                 |
              Event
            /       \
        Booking   Matchmaking prototype with fixtures
            |
          Payment
            |
     Confirmed participant integration
            |
        Matchmaking production flow
            |
     Notification + event experience
            |
     Moderation hardening + production readiness
```

Notification and basic moderation concerns begin early, but their complete service extraction follows the critical transaction flow.

## 4. Phase 0 — decisions, contracts, and engineering foundation

### Objectives

Remove irreversible ambiguity and establish conventions shared by every component.

### Required decisions

- Minimum age and age-at-event calculation.
- Community profile audience and field allow-list.
- Verification method and approval/moderation requirement.
- Partner preference and event matching-group policy.
- Matching questionnaire, public versus private answers, deal-breakers, and initial weights.
- Booking hold duration, capacity categories, one-booking policy, cancellation, refund, waitlist, and no-show rules.
- Event rounds, organizer override policy, reveal consent, and post-event responses.
- PayHere merchant/currency/sandbox and production callback/reconciliation policy.
- Retention, deletion/anonymization, audit, backup, and legal/safety policy.

Unresolved items must be recorded as open questions with owners. Use reversible safe defaults only when they do not create a hidden permanent policy.

### Engineering deliverables

- Repository handbook and agent instructions.
- API conventions and problem-details error format.
- Event envelope, naming, versioning, routing, retry, and DLQ conventions.
- Go service layout convention and frontend workspace convention.
- Database migration convention.
- Correlation/trace propagation convention.
- Local Docker Compose design.
- CI repository checks and future reusable workflows.
- Initial threat model and data classification.

### Exit criteria

- Required product decisions are accepted or explicitly assigned.
- Architecture and ownership are approved.
- Initial contracts can be reviewed without source code.
- Team can run one minimal service and dependency locally once code is introduced.

## 5. Phase 1 — Account/Profile vertical slice

### Business outcome

A user can register, verify, sign in, manage a safe community profile and private preferences, and access an authenticated member shell.

### Backend deliverables

- Account aggregate, credentials, roles/scopes, verification, refresh sessions, profile, visibility, preferences, interests, questionnaire answers, blocks, and account status.
- Registration, login, refresh, logout/revocation, self read/update, preferences replace, safe profile discovery, block/unblock, and deactivation endpoints.
- Password hashing, login throttling, normalized unique email, token signing/JWK publication, refresh reuse detection.
- Profile public allow-list and contact-information validation/quarantine.
- `AccountRegistered`, `ProfileApproved`, `ProfileHidden`, `AccountDeactivated`, and block-related facts as approved.

### Frontend deliverables

- Registration, verification, login/logout.
- Profile completion and private preference/questionnaire forms.
- Safe profile preview showing exactly what others can see.
- Authenticated route handling and session-expiry behavior.
- Block/report entry points; reporting may use an initial moderation module.

### Required tests

- Registration uniqueness and normalization.
- Password and refresh-session security.
- Authorization/ownership for every self/member/admin path.
- Public profile field leakage tests.
- Block symmetry and exclusion behavior.
- Profile validation including attempted contact details.
- Token expiry, rotation, revocation, and reuse.

### Exit criteria

- A verified test user can complete the journey through the web application.
- No private fields appear in community responses, tokens, logs, or events.
- Account lifecycle and events are idempotent and observable.

## 6. Phase 2 — Event vertical slice

### Business outcome

Organizers can manage events and members can discover eligible published events.

### Backend deliverables

- Event aggregate, organizer assignment, venue/broad location, schedule, registration window, price/currency, configured limits, ruleset reference, status, and version.
- Organizer/admin create, update, publish, open/close registration, cancel, and list operations.
- Member event discovery with cursor pagination and bounded filters.
- PostGIS only if approved location discovery requires it.
- Event lifecycle validation and optimistic concurrency.
- Event lifecycle and capacity-policy events.

### Frontend/admin deliverables

- Member event list/detail.
- Organizer event create/edit/publish/lifecycle controls.
- Clear display of registration state, price, policy, and availability disclaimer.

### Required tests

- Invalid date/lifecycle transitions.
- Organizer scope and stale update rejection.
- Discovery visibility and pagination.
- Price precision/currency.
- Cancellation behavior before bookings are integrated.

### Exit criteria

- A published/open event is discoverable by an eligible member.
- Only assigned organizers/admins can mutate it.
- Event states and changes are versioned; the Event service does not retain an audit trail.

## 7. Phase 3 — Booking and capacity

### Business outcome

A member can reserve a confirmed pay-at-venue seat immediately, or an online-payment hold for a limited time, without overselling the event.

### Backend deliverables

- Booking, seat hold, capacity allocation, immutable price/policy snapshot, attendance placeholder, inbox/outbox.
- Create hold, read own booking, list own bookings, cancel, expire hold, and internal authoritative usage query.
- Unique active booking per member/event.
- Atomic conditional allocation or short lock protecting last-seat behavior.
- Hold-expiry worker and idempotent release.
- `BookingPending`, `HoldExpired`, and `BookingCancelled` events.

### Frontend deliverables

- Reserve action, countdown/expiry state, booking details, cancellation, sold-out and conflict behavior.

### Required tests

- Concurrent last-seat attempts.
- Repeated request with same/different idempotency key.
- Duplicate booking, expired registration, ineligible account/event.
- Hold expiry and allocation release.
- Cancellation authorization and state transitions.
- Event capacity-policy version race.

### Exit criteria

- Load/concurrency tests prove capacity cannot be exceeded.
- Holds expire safely and repeat processing is harmless.
- Booking price/currency snapshot is immutable and ready for Payment.

## 8. Phase 4 — Payment and confirmed booking

### Business outcome

A member can pay through PayHere and receive exactly one correctly confirmed booking.

### Backend deliverables

- Payment, callback receipt/fingerprint, provider reference, refund, reconciliation item, inbox/outbox.
- Initiate payment using booking ID only; derive amount/currency server-side.
- Generate PayHere request/hash through an isolated provider adapter.
- Validate callback signature, merchant, order, exact amount/currency, booking relation, state, and replay.
- Idempotent `PaymentCompleted`/`PaymentFailed` events.
- Booking consumer transitions valid holds to confirmed and publishes `BookingConfirmed`.
- Pending/late/mismatch review and scheduled reconciliation.

### Frontend/support deliverables

- PayHere redirect/initiation, pending/success/failure/review states.
- Booking confirmation status polling or event-driven refresh.
- Restricted support/reconciliation view when approved.

### Required tests

- Valid, malformed, invalid-signature, wrong-merchant, wrong-order, wrong-amount, wrong-currency callbacks.
- Duplicate and reordered callbacks.
- Provider timeout and reconciliation.
- Broker outage after local commit.
- Hold expiry before late success.
- Consumer duplicate delivery and booking confirmation idempotency.
- Monetary precision and audit immutability.

### Exit criteria

- PayHere sandbox end-to-end journey passes.
- No client-controlled amount can affect stored/verified payment.
- Every successful callback leads to at most one payment completion and booking confirmation.
- Late and mismatch cases are recoverable and visible to operations.

## 9. Phase 5 — Matchmaking core

### Business outcome

The system creates reproducible, explainable event pairings from confirmed eligible participants and allows organizer review.

### Backend deliverables

- Versioned ruleset and questionnaire dimensions.
- Immutable participant/profile/preference snapshots.
- Hard eligibility filter with reason codes.
- Component scoring and weighted total.
- Maximum-weight pairing strategy and deterministic tie-breaking.
- Versioned matching run, pair suggestions, unmatched reasons, override audit, lock/publish.
- Confirmed/cancelled/restricted/block events update eligibility projections.

### Admin deliverables

- Participant eligibility summary.
- Generate run with ruleset version.
- View pair score and safe generalized reasons.
- Replace/override with required reason.
- Lock and publish immutable run.
- View unmatched participants and reason codes.

### Required tests

- Every hard constraint and combination boundary.
- Exact component and total score fixtures.
- Symmetry/asymmetry rules as specified.
- Optimizer global result, tie-breaking, unmatched behavior, repeat-pair penalties.
- Same snapshots/ruleset always produce same output.
- Block/restriction/cancellation immediately excludes unlocked runs.
- Locked history cannot be mutated.
- Organizer authorization and override audit.
- Performance at expected event size and larger safety margin.

### Exit criteria

- A confirmed event cohort produces a reproducible proposed run.
- Organizer can understand reasons, override, and lock.
- Private answers do not leak in explanations/events/logs.
- All algorithm behavior matches `docs/matchmaking/README.md`.

## 10. Phase 6 — Event interaction, responses, and notifications

### Business outcome

Members receive the right event information, complete structured responses, and progress through approved mutual-interest/reveal workflows.

### Deliverables

- Notification templates and delivery workers for registration, booking, payment, event reminder/change, pairing publication, and approved response outcomes.
- Authenticated in-app notification feed, unread/read controls, member navigation bell/history, and accessible popup updates.
- Member match/event surface with policy-limited information.
- Continue/switch/interest response uniqueness and deadline rules.
- Consent recording and reveal policy implementation.
- Feedback, comfort/safety rating, report path, and no-show handling.
- Delivery retries, suppression, provider failures, and notification audit.

### Required tests

- No notification leaks hidden identity/private preference.
- Duplicate events create no duplicate delivery unless policy permits.
- Response/reveal authorization, deadlines, and state transitions.
- Mutual consent and one-sided/no-consent behavior.
- Provider outage and retry/DLQ behavior.

### Exit criteria

- Complete register-to-event-to-response journey passes end to end.
- Safety controls are present at every interaction surface.

## 11. Phase 7 — Moderation, security, and production hardening

AWS staging progress: the S3-backed Terraform root manages the two-zone VPC, ECR, Jenkins, EKS 1.36 foundation, and private Single-AZ RDS. Two private nodes are Ready across zones; core add-ons, private ECR pull, and PayHere Sandbox HTTPS egress passed. Seven service databases and migrations are verified. Argo CD now reconciles only the restricted GitOps bootstrap. Next implement broker infrastructure, ingress/TLS, workload secret delivery, service manifests, observability, and application smoke tests as separate reviewed slices. An EKS cluster alone does not deploy MatchMate. See [ADR-0014](../adr/0014-staging-eks-foundation.md), [ADR-0015](../adr/0015-staging-single-az-postgres.md), [ADR-0016](../adr/0016-staging-gitops-bootstrap.md), and the [runbook](../runbooks/eks-staging.md).

The staging ECR slice is applied: eight immutable AES-256 repositories, untagged-image retention, and a regional Basic scan-on-push filter. A read-only plan after application on 2026-12-04 showed no changes. See [ADR-0010](../adr/0010-staging-ecr-registry.md). Jenkins build #13 published eight single-image manifests under one immutable tag and all eight ECR Basic scans completed with zero reported findings. This does not establish application dependency safety or a deployed staging workload; see the [Jenkins ECR publishing runbook](../runbooks/jenkins-ecr-publishing.md).

Cloud CI Phase 1 deployed the opt-in single EC2 Jenkins controller with SSM-only access, no inbound rules, zero build executors, an encrypted snapshot, and an application startup restore drill. Its Free Plan status, pinned Ubuntu AMI, non-root AWS identity, and Terraform plan were checked before creation. The Windows job remains the ECR publisher. Scheduled backups, an independent EC2 boot recovery drill, and stronger key-access controls remain production gates. See [ADR-0011](../adr/0011-staging-jenkins-controller.md) and the [controller runbook](../runbooks/jenkins-ec2-controller.md).

Cloud CI Phase 2 first validated a separate `t3.small` Linux agent (build #5). The learning lab then resized its controller to `m7i-flex.large` and moved the validation executor to a separate Unix account on that same host, connecting through loopback SSH. Jenkins UI moved to loopback port 18088 so the browser test stack can use GraphQL port 8080. Linux build #8 passed frontend, eight Go suites, and the Event browser journey; Compose removed its containers and volumes. The pipeline follows `gehan` for development validation and has no ECR publishing. The trusted Windows `main` job remains the staging ECR publisher until a scoped Linux role and publishing stage are verified. See [ADR-0013](../adr/0013-single-host-jenkins-lab.md) and the [single-host runbook](../runbooks/jenkins-single-host.md). This shared-host setup is for trusted educational CI, not production isolation.

### Business outcome

MatchMate can be operated safely, audited, recovered, and deployed predictably.

### Deliverables

- Full moderation case/action/appeal workflow and restricted access.
- Profile content/media review and contact-information prevention.
- Threat-model closure, penetration/security review, dependency and image scanning.
- Gateway/WAF/rate-limit policies and managed secrets.
- Structured logs, metrics, traces, dashboards, SLOs, and alerts.
- PostgreSQL backups/PITR, RabbitMQ policies, DLQ replay, reconciliation, and restore drills.
- CI quality gates, signed images, staging, production approval, progressive rollout, smoke tests, rollback.
- Operational runbooks and on-call ownership.

### Required tests

- Authorization matrix and admin misuse scenarios.
- PII/log/event leakage and account deletion/anonymization.
- Credential stuffing, token theft/reuse, callback replay, upload abuse, injection/SSRF as applicable.
- Database/broker/provider failure and recovery.
- Load, soak, queue recovery, backup restore, and rollback rehearsal.

### Exit criteria

- Production-readiness checklist is complete.
- Approved SLO/RPO/RTO are demonstrated.
- Security/privacy/safety owners sign off.
- Staging deployment and restore/rollback rehearsals pass.

## 12. Standard service implementation layout

Each Go service should converge on a structure similar to:

```text
service-name/
|-- cmd/api/ or cmd/worker/       process entry points
|-- internal/domain/              aggregates, values, invariants
|-- internal/application/         use cases and ports
|-- internal/adapters/http/       handlers and DTO mapping
|-- internal/adapters/postgres/   repositories and generated queries
|-- internal/adapters/rabbitmq/   producers/consumers
|-- migrations/                   service-owned schema migrations
|-- tests/ or colocated tests
|-- Dockerfile
|-- go.mod
`-- README.md
```

Exact names may change through an ADR, but domain logic must not depend directly on transport/provider frameworks.

## 13. Standard feature workflow

For every story:

```text
Confirm requirement/open questions
-> identify owner and invariants
-> update contract/design/change baseline
-> implement domain rules with unit tests
-> implement migration/repository with component tests
-> implement HTTP/events with contract tests
-> implement UI/admin path where applicable
-> add observability, audit, and failure behavior
-> run end-to-end/security/performance tests as required
-> update canonical docs and before/after record
-> review and merge
```

## 14. Pull-request sizing and dependency rules

- Prefer one deployable behavior per pull request.
- Contract-first changes may be separate, but consumers must not deploy against unsupported required fields.
- Use backward-compatible expansion before producer/consumer behavior changes.
- Database contraction occurs only after old readers/writers are removed and observed.
- Feature flags must have an owner, removal condition, safe default, and documentation.
- A temporary shortcut must be recorded as debt with scope and removal criteria; never disguise it as target architecture.

## 15. Phase status tracking

When implementation starts, maintain this table in the same pull request as phase changes:

| Phase | Status | Owner | Evidence | Blocking decisions |
|---|---|---|---|---|
| 0 Foundation | In progress | Project team | Root Bun workspace and tested `frontend/apps/web` public landing slice | Product/policy decisions and contracts |
| 1 Account/Profile | In review | Project team | Go API/migration/outbox relay, PostgreSQL schema, v1 contracts, web registration/login/profile routes, unit tests | Production email delivery, rate-limit/gateway policy, integration/E2E/security evidence |
| 2 Event | In progress | Project team | Go API/migration, scoped lifecycle/discovery, JWK auth, outbox relay, v1 contracts, member/admin UI, unit/component harness/smoke script | Policy history/Booking validation, later states, live component/browser/failure evidence |
| 3 Booking | In progress | Project team | Go API/domain, PostgreSQL capacity/booking migration, Event price snapshot adapter, expiry worker, Payment inbox consumer, outbox relay, v1 contracts and unit tests | Cancellation/waitlist/attendance policy; component/contention/failure evidence |
| 4 Payment | In progress | Project team | Go API/domain/provider adapter, PostgreSQL migration, initiation/callback/status v1 contracts, invalid callback rejection, serialized checkout initiation, audited read-only admin review queue, unit and disposable-schema PostgreSQL component tests, outbox relay, pending reconciliation classification, Booking snapshot/consumer integration, sandbox/live runbook | No-refunds policy publication and exception process; provider retrieval/automatic resolution, RabbitMQ failure evidence, PayHere sandbox/live evidence, gateway rate limits and observability |
| 5 Matchmaking | In progress | Project team | Deterministic Go engine, PostgreSQL migration, `prototype-v1` fixtures, admin-only lifecycle API/UI, member APIs, v1 contracts, optimizer and admin-client tests | Production questionnaire/groups/rounds approval, Booking/Moderation consumers, relay/performance/concurrency evidence |
| 6 Interaction/Notification | In progress | Project team | Notification Go API/migrations, owner-scoped in-app feed/read state, member bell/history/popup UI, PostgreSQL inbox/templates/deliveries/attempts/suppression, Account/Booking RabbitMQ consumer, retry worker, development sink, OpenAPI/AsyncAPI, unit/component harness, Compose/runbook | Real email provider credentials/contact resolution, channel/preference/reveal policy, remaining recipient projections, failure/production evidence |
| 7 Production hardening | In progress | Project team | Moderation Go API/database, action/appeal workflow, expiry/outbox, private effective-safety reads from Account/Booking/Matchmaking/Notification, appeal-only suspended sessions and browser appeal route, Booking entry eligibility, Notification send/feed suppression, focused race/reversal tests, disposable PostgreSQL component coverage | Strict cross-service race resolution, existing paid-booking policy, moderator browser UI, RabbitMQ failure/load evidence, approved safety/retention/SLA policy, hosting/SLO/compliance/operations |

Allowed status values are `Not started`, `In progress`, `Blocked`, `In review`, and `Complete`. A phase is `Complete` only when its exit criteria and evidence are present.
