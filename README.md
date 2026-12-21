# MatchMate

Account migration 3 adds private usernames. New members register with username/password, adult DOB, nickname, and privacy consent, without email verification. The privately bootstrapped administrator signs in at the shared `/login` with `admin` and the operator-held password; no authenticator code is required. Google signup, recovery email, and online payment remain paused. Username registration is enabled on the staged CloudFront and Vercel frontends after Account/GraphQL promotion and origin verification. See [ADR-0021](docs/adr/0021-username-registration-and-password-only-admin.md) and the [Account runbook](docs/runbooks/account-security.md).

AWS staging was rebuilt on 2026-12-21 with Spot Jenkins, one single-zone Spot EKS worker, one NAT gateway and private Single-AZ RDS. Account, Moderation, Event, Booking, Matchmaking and the GraphQL gateway are deployed with RabbitMQ and private Prometheus/Grafana monitoring. The unified frontend is available at https://dnv6vo8dv7ehr.cloudfront.net through private S3 and a CloudFront VPC origin, and at the Vercel production URL through its same-origin GraphQL proxy. The owner deferred Payment and verification email; username signup is enabled and venue payment is the supported event option. The first private administrator is created; authenticator confirmation is no longer required under ADR-0021. See [the current rebuild runbook](docs/runbooks/spot-rebuild.md) and [ADR-0020](docs/adr/0020-single-worker-spot-rebuild.md).

Historical retirement record: EKS and both NAT gateways were retired on 2026-12-10. Further teardown later removed compute, data, secrets, images and remote state. The current rebuild did not restore the deleted data. See the [retirement and recovery runbook](docs/runbooks/eks-staging.md#retirement-procedure-only-when-approved) and [prior rollout evidence](docs/runbooks/staging-workload-rollout.md). Prior phase evidence below must not be read as current resource inventory.

Staging GitOps tracks reviewed `main` manifests. The restricted root/check bootstrap is separate from the Phase 6 private RabbitMQ broker. A trusted operator bootstrapped credentials; durable messaging, private ingress, pod restart, and isolated snapshot restore have been verified. Terraform owns EBS CSI and Pod Identity. MatchMate application services remain separate deployment slices. See the [Kubernetes source guide](infrastructure/kubernetes/README.md), [ADR-0017](docs/adr/0017-staging-rabbitmq-persistence.md), and the [broker runbook](docs/runbooks/rabbitmq-staging.md).

Venue bookings now support administrator-recorded cash or external card collection followed by check-in for eligible confirmed attendees. Confirmed venue seats have no cancellation option. See [ADR-0006](docs/adr/0006-venue-collection-and-checkin.md).

Account security now has email verification and password recovery links (through Notification SMTP), administrator TOTP when configured, durable Account-owned login/discovery limits, JWT signing-key overlap, and password-confirmed account deletion with Account-owned data minimization. The default local notification sink does not deliver email links; configure SMTP to test them. Start with [Account security runbook](docs/runbooks/account-security.md). Cross-service retention, live SMTP evidence, edge limits, and MFA recovery remain production gates.

Administrators can attach one optional image while an event is a draft. The Event Service stores a sanitized JPEG, and published event pages use it instead of rotating artwork. See [ADR-0002](docs/adr/0002-event-image-storage.md).

Event publication now requires the accepted `event-publication-v1` image-rights, content-moderation, and event-safety review. Event retains the approving administrator, UTC time, and procedure version, and the browser journey is enforced in CI. See [ADR-0007](docs/adr/0007-event-publication-approval.md).

Event drafts support pay at venue, PayHere online, or both (see [ADR-0001](docs/adr/0001-event-payment-choice.md)). A venue reservation confirms a seat immediately but remains unpaid until staff records collection at the entrance. Existing events retain online-only behavior. A production deployment without Payment/Matchmaking remains separate work.

MatchMate is a privacy-first, community-driven blind-dating platform focused on helping people move from online discovery to safe, organized, real-world dating events.

This repository is a monorepo for one role-aware MatchMate website, a Go GraphQL gateway, Go microservices, API and event contracts, infrastructure definitions, and technical documentation.

## Planned technology stack

- Frontend: React, TypeScript, TanStack Router, TanStack Query, TanStack Form, Zod, and Vite
- Frontend tooling: Bun for package management and script execution; Vite for development and production builds
- Backend: Go microservices
- Browser API: schema-first GraphQL BFF; service APIs remain REST/JSON internally
- Databases: PostgreSQL with independent ownership per service
- Messaging: RabbitMQ
- Payments: PayHere
- Containers: Docker and Docker Compose
- CI/CD: GitHub Actions for PR checks and a main-only OIDC/SSM trigger; cloud Jenkins tests and publishes ECR images and frontend assets; reviewed digest promotion and Argo CD deploy Kubernetes workloads.
- Cloud CI staging: one Spot `m7i-flex.large` EC2 hosts the loopback Jenkins controller and SSH agent. The controller has zero executors and the agent has one. `Jenkinsfile.linux` validates `gehan`; the trusted-main publisher tests and publishes nine ECR images and the frontend. GitHub queues it through OIDC/SSM without public Jenkins ingress or periodic polling. The shared host is a single trust domain for trusted code only. See [ADR-0020](docs/adr/0020-single-worker-spot-rebuild.md) and the current rebuild runbook.
- Observability: OpenTelemetry with a suitable metrics, logs, and tracing backend

## Repository structure

```text
Match-Mate-Dating-Web/
|-- frontend/
|   |-- apps/
|   |   |-- web/                   Unified member/admin React/TanStack application
|   |   `-- admin/                 Admin UI source consumed by the unified web build
|   `-- packages/
|       |-- graphql-client/        Shared GraphQL HTTP/session client
|       |-- ui/                    Shared frontend design system
|       |-- validation/            Frontend validation and generated client helpers
|       `-- telemetry/             Frontend observability helpers
|-- services/
|   |-- graphql-gateway/           Browser-facing GraphQL schema and BFF resolvers
|   |-- account-service/           Authentication, profiles, preferences, and blocks
|   |-- event-service/             Event catalog, schedules, pricing, and policies
|   |-- matchmaking-service/       Rule-based compatibility and event pairing
|   |-- booking-service/           Ticket holds, capacity, bookings, and attendance
|   |-- payment-service/           PayHere payments and reconciliation
|   |-- notification-service/      Email, SMS, and other notifications
|   `-- moderation-service/        Reports, moderation, and safety actions
|-- contracts/
|   |-- openapi/                   Internal service REST API contracts
|   `-- asyncapi/                  RabbitMQ event contracts
|-- infrastructure/
|   |-- docker/                    Container build conventions
|   |-- compose/                   Local multi-service environment
|   |-- gateway/                   API gateway and edge configuration
|   |-- kubernetes/                Future orchestration manifests
|   `-- terraform/                 Applied AWS staging VPC, ECR, Jenkins, and EKS foundation
|-- docs/
|   |-- architecture/              Architecture documents and diagrams
|   |-- development/               VS Code and developer workstation setup
|   |-- design/                    Canonical Midnight Chemistry design system
|   |-- implementation/            Phased development plan and completion criteria
|   |-- matchmaking/               Deterministic matching specification
|   |-- data/                      Database ownership, schemas, and migrations
|   |-- testing/                   Test strategy and CI quality gates
|   |-- change-management/         Required before/after project history
|   |-- adr/                       Architecture decision records
|   |-- api/                       API usage and integration guidance
|   |-- security/                  Privacy, security, and threat-model documents
|   `-- runbooks/                  Operational and incident procedures
|-- tests/
|   |-- contract/                  Cross-service compatibility tests
|   |-- e2e/                       Critical user-journey tests
|   `-- performance/               Capacity and load-test plans
|-- .vscode/                       Shared extension recommendations and workspace settings
|-- .editorconfig                  Cross-editor formatting conventions
|-- .gitattributes                 Repository line-ending and binary-file rules
|-- Makefile                       Common setup, run, test, build, and cleanup commands
`-- .github/                       Repository governance and future GitHub Actions
```

## Architecture principles

- The repository is shared, but every application and service remains independently deployable.
- Each Go service owns its domain logic, database, migrations, and runtime configuration.
- Services do not read or write another service's database.
- The browser uses GraphQL for immediate operations; the gateway calls service-owned REST APIs, while RabbitMQ carries durable business events.
- Matchmaking uses transparent rules, weighted scoring, and deterministic pairing optimization without machine learning.
- Personally identifiable information and private matching preferences are not exposed in community profiles.
- Shared packages contain technical utilities or frontend components, not shared microservice domain models.

## Current status

The browser-facing migration now uses one GraphQL endpoint and one role-aware web application. The GraphQL gateway is a BFF over the existing service REST contracts; it does not own domain data or replace RabbitMQ.

The repository contains executable Account/Profile, Event, deterministic Matchmaking, Booking, Payment, Notification, and Moderation slices. Moderation reports/actions/appeals publish minimum-safe facts. Account, Booking, Matchmaking, and Notification read current effective actions through a private, fail-closed Moderation API at safety-sensitive decisions. Suspended members can use the restricted browser appeal route, and administrators see current entry eligibility for event registrations. See [ADR-0005](docs/adr/0005-authoritative-moderation-safety-reads.md) for the remaining race and policy limits.

The Account/Profile slice, initial Event vertical slice, and deterministic Matchmaking prototype are executable.
Event provides scoped draft management, lifecycle commands, safe future-event
discovery, optimistic concurrency, a service-owned PostgreSQL migration,
audit/outbox relay, v1 contracts, member discovery pages, and an administrator-only
event workspace. Matchmaking includes an administrator-only generation/review/override/lock/publish interface and currently uses versioned development fixtures until production Booking and Moderation consumers exist. Booking and Payment provide the first executable hold, immutable-price, PayHere-initiation, callback, outbox, and confirmation-consumer flow; real PayHere sandbox evidence, refunds, attendance, and production delivery remain incremental work.
Notification consumes minimum-safe Account and Booking facts, deduplicates them in its independent PostgreSQL database, applies account suppression, and runs a retryable delivery worker against a development-only privacy-safe sink. Authenticated members receive an owner-scoped in-app feed through the navigation bell, history page, unread controls, and polling-based popup toasts, and can control approved email categories. Production SMTP refuses to start without a verified-sender attestation; its no-send preflight and audited terminal-delivery replay are documented in the [Notification runbook](docs/runbooks/notification-local.md). A real provider-domain verification, secret-manager configuration, and canary delivery record still require the deployment owner's provider account.

## Quick start

Prerequisites are Go 1.26+, Bun 1.3+, and Docker Desktop with Docker Compose.
GNU Make is optional. Keep Docker Desktop running.

First-time setup on Windows:

```powershell
bun install --frozen-lockfile
go -C services/account-service mod download
```

Start the backend from the repository root:

```powershell
docker compose up --build -d
```

For Vercel frontend hosting, the root `vercel.json` sends direct client-route visits to the SPA entry point. See [web deployment settings](frontend/apps/web/README.md); the Go GraphQL gateway still requires its own public HTTPS deployment.

In a second terminal, start the unified frontend:

```powershell
bun run dev
```

Open `http://localhost:5173`. Members and administrators use the same login. The backend-issued role routes administrators to protected `/admin`; member features remain separately protected. The browser calls `http://localhost:8080/graphql`. Docker automatically runs the idempotent database migration and
creates the shared development users.

If GNU Make is installed, `make start` performs those two startup steps for you:
it starts the Docker backend, then keeps the frontend development server running in
the same terminal.

Verify backend startup:

```bash
make status
```

Migration and seed jobs should show `Exited (0)`, which means success. PostgreSQL databases, RabbitMQ, APIs on ports `8081` through `8087`, and the long-running workers should show `Up`.

In a second terminal, start the unified frontend:

```bash
make apps
```

Open `http://127.0.0.1:5173`. The API is available at `http://localhost:8081`, and RabbitMQ management is at `http://localhost:15672` using `matchmate` / `matchmate`.

Shared web login:

```text
Email: member@example.test
Password: MatchMateDev123!
```

Administrator login at `http://localhost:5173/login`:

```text
Email: admin@example.test
Password: MatchMateDev123!
```

Additional development users are `community@example.test`, `moderator@example.test`, `organizer@example.test`, and `suspended@example.test`; all use the same public development-only password. These accounts never belong in staging or production. The organizer fixture cannot create events or manage matchmaking runs.

## Make command reference

```text
make help                         Show all commands
make setup                        Install Bun and Go dependencies
make start                        Start backend, then the unified frontend
make backend                      Start/rebuild the local backend
make apps                         Start the unified member/admin frontend
make frontend                     Start the unified frontend only
make status                       Show running and completed containers
make logs                         Follow backend/infrastructure logs
make test                         Run backend and frontend tests
make build                        Validate/build backend and frontend
make stop                         Stop containers; preserve database data
```

If GNU Make is unavailable, the underlying Bun, Go, and Docker commands remain documented in the Account service and Compose READMEs.

## Suggested implementation order

1. Confirm product policies, privacy rules, matching questions, and event workflows.
2. Define OpenAPI and AsyncAPI contracts.
3. Build the frontend foundation and Account/Profile Service.
4. Add Event Service.
5. Add Booking capacity and hold flow.
6. Add Payment Service and confirmed-booking integration.
7. Implement Matchmaking Service and administrator review/lock workflow.
8. Expand Notification from its Account/Booking development slice to approved providers and remaining safe recipient facts.
9. Add event interaction, moderation hardening, observability, security, and production delivery.

## Documentation

This repository is designed to be understandable without external project documents. Developers and coding agents must read the following files before making changes:

1. [`AGENTS.md`](AGENTS.md) — mandatory engineering and documentation rules.
2. [`docs/README.md`](docs/README.md) — canonical project handbook index.
3. [`docs/architecture/README.md`](docs/architecture/README.md) — complete system architecture and workflows.
4. [`docs/implementation/README.md`](docs/implementation/README.md) — phased implementation plan and definition of done.
5. The README belonging to the application, service, contract, or infrastructure area being changed.

Specialized references:

- [`docs/development/README.md`](docs/development/README.md) — VS Code, toolchain, Docker, secrets, and daily workflow setup.
- [`docs/design/README.md`](docs/design/README.md) — canonical Midnight Chemistry colors, typography, spacing, components, responsive behavior, imagery, and accessibility rules.
- [`docs/matchmaking/README.md`](docs/matchmaking/README.md) — deterministic matchmaking rules and pairing algorithm.
- [`docs/data/README.md`](docs/data/README.md) — database ownership, schemas, migrations, retention, and consistency.
- [`docs/testing/README.md`](docs/testing/README.md) — mandatory test strategy and CI quality gates.
- [`docs/change-management/README.md`](docs/change-management/README.md) — documentation synchronization and pull-request change summaries.

Documentation is part of the product. Any change to behavior, APIs, events, data, security, deployment, or workflows must update the relevant documentation in the same pull request.
