# MatchMate

MatchMate is an event-based matchmaking platform and a software engineering and DevOps portfolio project built with Go microservices, GraphQL, React/TypeScript and AWS.

[Live application](https://match-mate-dating-web.vercel.app) · [AWS-hosted application](https://dnv6vo8dv7ehr.cloudfront.net) · [Deployment and DevOps walkthrough](docs/deployment/README.md) · [Developer setup](docs/development/README.md)

## Project and DevOps work

This repository demonstrates application development, containerization, infrastructure provisioning, automated testing, artifact publication, reviewed GitOps deployment and infrastructure monitoring.

- Built domain services with independent PostgreSQL ownership and RabbitMQ business events.
- Developed deterministic matchmaking using eligibility filters, weighted scores and pairing without machine learning.
- Defined AWS networking, ECR, private EC2 Jenkins, EKS, RDS and frontend hosting through Terraform.
- Connected GitHub Actions, Jenkins and Argo CD to test code, publish images and promote reviewed deployments.
- Added browser journeys with Playwright and infrastructure monitoring with Prometheus and Grafana.
- Documented setup, migrations, operational access and rollback procedures.

## Current deployment scope

Last release verified on 22 December 2026. The deployment is a working staging environment for portfolio demonstrations. Current event listings offer free practice reservations.

| Component | Current scope |
|---|---|
| Frontend | One role-aware React/TanStack application on private S3/CloudFront and Vercel |
| EKS workloads | Account, Event, Booking, Moderation, Matchmaking and GraphQL, with configured background workers |
| Data | Private Single-AZ RDS with seven service databases and separate application/migration credentials |
| Messaging | Private persistent RabbitMQ |
| CI | Private Spot EC2 Jenkins controller with a separate agent process on the same host |
| Worker compute | One private managed Spot EKS worker in one zone, one NAT gateway |
| Monitoring | Private Prometheus, Grafana and Alertmanager for infrastructure monitoring |
| Deferred | PayHere activation, Google signup, verification email and SMTP-dependent Notification deployment |
| Further work | Application instrumentation, external alert delivery, recovery drills and remaining live service journeys |

The EKS control plane uses subnets across two zones. The worker and database configuration does not provide application high availability. Earlier two-worker inventories and retired-environment recovery evidence are historical. Follow the [current rebuild runbook](docs/runbooks/spot-rebuild.md).

## Architecture at a glance

```mermaid
flowchart LR
    User[Member or administrator] --> Web[Vercel frontend]
    User --> Edge[CloudFront]
    Web -->|API proxy| Edge
    Edge -->|Static assets| S3[Private S3]
    Edge -->|VPC origin| ALB[Private ALB]
    ALB --> Gateway[GraphQL gateway in EKS]
    Gateway -->|REST JSON| APIs[Go services]
    APIs --> RDS[Private service databases]
    APIs <-->|Business events| MQ[RabbitMQ]
```

Services own their data, domain authorization and migrations. See the [architecture handbook](docs/architecture/README.md) and [DevOps walkthrough](docs/deployment/README.md).

## Code to deployment

```mermaid
flowchart LR
    PR[Pull request] --> Checks[GitHub Actions checks]
    Checks --> Main[Merge to main]
    Main --> Trigger[OIDC and SSM trigger]
    Trigger --> Jenkins[Jenkins tests and builds]
    Jenkins --> ECR[Immutable ECR images]
    ECR --> Review[Review and commit image digests]
    Review --> Argo[Argo CD sync]
    Argo --> EKS[Kubernetes rollout]
    Jenkins --> Assets[Publish S3 frontend assets]
    Main --> Vercel[Vercel production build]
```

A successful trigger confirms dispatch. Jenkins results establish build success. Reviewed manifest promotion and Argo CD sync establish Kubernetes rollout. Frontend changes publish through separate S3 and Vercel paths.

## Technology

Go · React · TypeScript · TanStack · GraphQL · REST/JSON · PostgreSQL · RabbitMQ · Bun · Vite · Docker Compose · Terraform · AWS · Jenkins · GitHub Actions · Argo CD · Prometheus · Grafana · Playwright

Payment and Notification implementations remain available for continued development. Full application metrics and tracing remain ongoing work.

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
|   |-- kubernetes/                Workloads, Argo CD and monitoring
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
`-- .github/                       Repository governance and GitHub Actions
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
