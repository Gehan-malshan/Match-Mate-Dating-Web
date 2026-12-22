# MatchMate

**An event-based matchmaking platform built with Go, React and Kubernetes on AWS.** Members discover events and reserve seats. Administrators manage registration and review suggested pairings. Private preferences stay out of community profiles.

[Explore events on Vercel](https://match-mate-dating-web.vercel.app/events) · [Open the AWS site](https://dnv6vo8dv7ehr.cloudfront.net/events) · [Run locally](#run-locally) · [View CI runs](https://github.com/Gehan-malshan/Match-Mate-Dating-Web/actions)

**Try it as a guest.** Open an event to see its schedule, registration window and ticket details. The staging listings are fictional. Free practice reservations require sign-in and do not arrange a real meetup.

[![MatchMate event directory showing free practice reservations for coffee, music and board games](docs/deployment/events.jpg)](https://dnv6vo8dv7ehr.cloudfront.net/events)

[Architecture](#system-architecture) · [Services](#service-ownership) · [Reservations](#how-a-reservation-works) · [Matching](#how-matchmaking-works) · [Delivery](#from-commit-to-deployment) · [AWS](#aws-infrastructure) · [Monitoring](#monitoring-and-recovery) · [Tests](#testing) · [Repository](#repository-guide)

## Engineering overview

| Area | Implementation | Where to inspect it |
| --- | --- | --- |
| Web | One React and TypeScript app with TanStack, Vite and Bun. Members and administrators share a login and use separate protected routes. | [Web app](frontend/apps/web/) |
| Backend | A Go GraphQL gateway routes browser requests to seven independently buildable Go services over REST/JSON. Five domain services are deployed in staging. | [GraphQL schema](services/graphql-gateway/graph/schema.graphqls) |
| Data | Each domain owns its PostgreSQL database and migrations. RabbitMQ carries business events between services. | [Data model](docs/data/README.md) · [Event contracts](contracts/asyncapi/) |
| Delivery | GitHub Actions checks changes. Jenkins tests and builds artifacts. Argo CD applies reviewed Kubernetes manifests. | [Workflows](.github/workflows/) · [Jenkins pipeline](Jenkinsfile.linux) · [Argo CD](infrastructure/kubernetes/argocd/) |
| Operations | Terraform provisions AWS infrastructure. Prometheus and Grafana expose cluster health. | [Terraform modules](infrastructure/terraform/modules/) · [Monitoring chart](infrastructure/kubernetes/platform/observability/) |

**Deployment scope.** The staging environment uses a single Spot worker to limit cost. A worker interruption can take the application offline. Google signup, verification email, online checkout and SMTP delivery are disabled. The matching engine can be exercised with local fixtures. Live event reservations do not automatically generate pairs.

## System architecture

Both public sites use the same backend. Vercel forwards the browser's `/graphql` requests to CloudFront. On the AWS site, CloudFront serves the web application and routes API traffic to a private load balancer.

```mermaid
flowchart TB
    Browser["Guest · Member · Administrator"]
    Browser -->|Vercel site| Vercel["Vercel · React app"]
    Browser -->|AWS site| Edge["Amazon CloudFront"]
    Vercel -->|GraphQL proxy| Edge
    Edge -->|Static files| Assets["Private S3 bucket"]
    Edge -->|VPC origin| ALB["Internal load balancer"]
    Gateway["GraphQL gateway · EKS"]
    APIs["Account · Event · Booking"]
    Safety["Moderation · Matchmaking"]
    Broker["RabbitMQ"]
    Gateway -->|REST / JSON| APIs
    Gateway -->|REST / JSON| Safety
    APIs -->|Outbox relays| Broker
    ALB -->|API requests| Gateway
    APIs --> DB[("RDS PostgreSQL")]
    Safety --> DB
    classDef compute fill:#e0f2fe,stroke:#0284c7,color:#0c4a6e
    class Gateway,APIs,Safety,Broker compute
```

The blue nodes run on the private EKS worker. The diagram groups services to keep the request path readable. Each domain uses its own database credentials on the shared RDS instance. The gateway combines API responses and owns no business tables. Services repeat authorization checks and exchange IDs across boundaries.

## Service ownership

| Service | Owns | Staging |
| --- | --- | --- |
| [GraphQL gateway](services/graphql-gateway/) | Browser queries, mutations and response composition | Deployed |
| [Account and Profile](services/account-service/) | Username registration, sessions, profile visibility and private preferences | Deployed |
| [Event](services/event-service/) | Drafts, images, publication, registration windows and ticket options | Deployed |
| [Booking](services/booking-service/) | Capacity, seat holds, confirmations, registration lists, venue collection and check-in | Deployed |
| [Moderation](services/moderation-service/) | Reports, suspensions, event exclusions, profile restrictions and appeals | Deployed |
| [Matchmaking](services/matchmaking-service/) | Eligibility, scoring, pairing, administrator review and consent | API deployed, fixture-based prototype |
| [Payment](services/payment-service/) | PayHere initiation, verified callbacks and payment state | Local, online payments disabled |
| [Notification](services/notification-service/) | In-app feed, preferences, delivery retries and replay | Local, provider delivery deferred |

**Privacy and safety.** Public visitors can browse events. Members control profile visibility. Community views use approved fields and exclude contact details and matching answers. Sensitive actions check current moderation decisions and fail closed when a required safety check is unavailable. Administrators manage events and review registrations through protected routes. There is no member-to-member chat.

## How a reservation works

An administrator publishes an event and opens registration within its configured window. A member selects an eligible event, reviews the practice notice and reserves a free seat. The same reservation appears in the administrator's registration list.

```mermaid
sequenceDiagram
    participant G as Web via GraphQL
    participant B as Booking
    participant E as Event
    participant S as Moderation
    participant D as Booking DB
    G->>B: Reserve with key
    B->>S: Check safety
    B->>E: Read ticket terms
    B->>S: Recheck eligibility
    alt Eligible and capacity available
        B->>D: Save booking and outbox
        B-->>G: Confirmed booking
    else Closed, excluded or full
        B-->>G: Reject the request
    end
```

Booking checks capacity atomically. Retrying the same command with its idempotency key avoids a second reservation. The outbox stores `BookingConfirmed` in the same transaction as the seat. A relay publishes it to RabbitMQ, where consumers can deduplicate retries. A venue confirmation reserves a seat. Staff record any collection separately.

[Booking implementation](services/booking-service/internal/) · [Registration API](services/graphql-gateway/graph/schema.graphqls) · [Moderation decisions](docs/adr/0005-authoritative-moderation-safety-reads.md)

## How matchmaking works

The [Go engine](services/matchmaking-service/internal/engine/) uses deterministic rules without machine learning. The [development seed](services/matchmaking-service/cmd/seed-dev/) supplies a reproducible ten-person cohort.

1. **Filter candidates.** Check reciprocal preferences, age, booking eligibility, blocks, exclusions and prior pairings. Safety rules take priority over compatibility.
2. **Score eligible pairs.** Combine weighted answers about relationships, personality, interests, lifestyle, values and language or location. Renormalize the weights when optional answers are missing.
3. **Optimize the group.** The Hungarian algorithm first maximizes the number of eligible pairs, then their total score. Deterministic tie-breaking makes a run reproducible. Someone can remain unmatched.
4. **Review and publish.** Administrators review participant codes, record overrides and recheck eligibility before locking the run. Members receive generalized reasons. Reveal decisions require explicit consent.

[Rules and examples](docs/matchmaking/README.md) · [Engine tests](services/matchmaking-service/internal/engine/engine_test.go) · [Prototype limits](services/matchmaking-service/README.md)

## From commit to deployment

```mermaid
flowchart TB
    Checks["Pull request · GitHub Actions"]
    Checks --> Main["Merge to main"]
    Main -->|Web build| Vercel["Vercel"]
    Main -->|Release paths| Trigger["GitHub OIDC → AWS Systems Manager"]
    Trigger --> Jenkins["Jenkins on EC2"]
    Jenkins -->|Static frontend| S3["S3 → CloudFront"]
    Jenkins -->|Container images| ECR["Amazon ECR · tags and digests"]
    ECR --> Review["Review scans and commit selected digests"]
    Review --> Argo["Argo CD · explicit application sync"]
    Argo --> EKS["EKS · migrations and rollout"]
    ECR -.->|Pull by digest| EKS
    classDef target fill:#dcfce7,stroke:#16a34a,color:#14532d
    class Vercel,S3,EKS target
```

1. **Check the change.** [GitOps policy](.github/workflows/staging-gitops-source.yml) validates Kubernetes source. Changes to relevant app paths also run [Playwright journeys](.github/workflows/event-browser-e2e.yml) against disposable Compose services.
2. **Start a trusted build.** For qualifying changes on `main`, [GitHub Actions](.github/workflows/staging-release-trigger.yml) assumes an AWS role through OIDC and dispatches a command through Systems Manager. Jenkins stays private. Documentation-only pushes skip this release trigger.
3. **Test and publish.** [Jenkins](Jenkinsfile.linux) installs locked dependencies, checks and builds the frontend, runs Go and administrator bootstrap tests, and exercises browser journeys. The publishing job records [image tags and digests](infrastructure/scripts/publish-staging-images.sh) in `ecr-images.txt` and `ecr-digests.txt`.
4. **Promote the backend.** Review scan findings, update the [staging manifests](infrastructure/kubernetes/workloads/staging/) with selected image digests and sync the application in Argo CD. Verify migration Jobs, readiness and the deployed digest. Publishing an image alone leaves the running workload unchanged.
5. **Check both frontends.** The [AWS publisher](infrastructure/scripts/publish-frontend.sh) uploads hashed assets before replacing the HTML entry point. [Vercel](vercel.json) builds independently. Check the affected route and GraphQL response on each site.

**Trace an actual release.** The [free reservation change](https://github.com/Gehan-malshan/Match-Mate-Dating-Web/pull/77) passed its [browser workflow](https://github.com/Gehan-malshan/Match-Mate-Dating-Web/actions/runs/51022386270) and [Jenkins dispatch](https://github.com/Gehan-malshan/Match-Mate-Dating-Web/actions/runs/51022386161). The dispatch result confirms the trigger ran. Build results, rollout health and user-visible behavior are separate checks.

## AWS infrastructure

[Terraform](infrastructure/terraform/) defines the staging infrastructure in `ap-south-1`. The two EC2 roles have different jobs. Jenkins builds artifacts on one private Spot host. A separate managed Spot worker runs application pods in EKS.

| Component | Responsibility and design choice |
| --- | --- |
| [VPC and NAT](infrastructure/terraform/modules/network/) | Private subnets isolate compute and data. A single NAT gateway provides outbound access. Inbound web requests use CloudFront and the private load balancer. |
| [CloudFront and S3](infrastructure/terraform/modules/edge/) | CloudFront provides HTTPS and routes static files and API calls to different origins. A separate, versioned S3 backend stores Terraform state with locking. |
| [Jenkins on EC2](docs/runbooks/jenkins-ec2-controller.md) | A private controller delegates builds to a separate agent process on the same host. Systems Manager provides operator access. |
| [ECR](infrastructure/terraform/modules/registry/) | Immutable container versions identify the commit and build. A digest pins the exact image used by a workload. |
| [EKS](infrastructure/terraform/modules/eks/) and EBS | Control plane subnets span two zones. One worker in one zone can remount persistent storage for RabbitMQ after replacement. |
| [RDS PostgreSQL](docs/runbooks/rds-staging.md) | A private Single-AZ instance hosts seven logical databases with separate application and migration roles. |
| [IAM and Secrets Manager](docs/adr/0018-staging-workload-secrets.md) | EKS Pod Identity grants scoped access. The Secrets Store CSI driver mounts approved workload secrets. Account stores member records in PostgreSQL. |

The [Spot deployment decision](docs/adr/0020-single-worker-spot-rebuild.md) explains the availability trade-off. The [account policy](docs/adr/0021-username-registration-and-password-only-admin.md) documents password-only administrator access and the absence of self-service recovery. Use fictional data in staging.

## Monitoring and recovery

```mermaid
flowchart LR
    N["Node exporter"] --> P["Prometheus"]
    K["Kubelet"] --> P
    S["kube-state-metrics"] --> P
    P -->|Metrics| G["Grafana"]
    P -->|Firing rules| A["Alertmanager"]
```

The [monitoring stack](infrastructure/kubernetes/platform/observability/values.yaml) runs privately in Kubernetes. Prometheus scrapes every 30 seconds with a 24-hour retention setting. Operators access dashboards through private tunnels or local port forwarding.

| Operational question | Inspect first |
| --- | --- |
| Did the build finish? | Jenkins stage results and archived Playwright traces for failures |
| Did the intended version reach EKS? | Argo CD revision, sync and health, then image digest, migration Jobs and ready replicas |
| Is the worker under pressure? | Grafana node CPU, available memory, disk usage and pod restarts |
| Is a dashboard missing data? | Prometheus target health and scrape errors before interpreting the panel |

**Recovery.** Restore a known frontend entry point with its retained assets, or revert the manifest to a known image digest and sync it. Check schema compatibility before rolling back. Database recovery requires its own restore procedure. See the [operations runbook](docs/runbooks/spot-rebuild.md).

**Remaining work.** Full application latency and error metrics, end-to-end traces, external alert delivery, fresh restore drills and live matching cohort validation remain open. Infrastructure dashboards alone cannot establish whether a member completed a booking.

## Run locally

Install Git, Docker with Compose v2.20+, Bun 1.3.14 and Go 1.26+. Start Docker, then run these commands from a terminal. No AWS account is needed for local development.

```sh
git clone https://github.com/Gehan-malshan/Match-Mate-Dating-Web.git
cd Match-Mate-Dating-Web
bun install --frozen-lockfile
docker compose up --build -d
docker compose ps -a
bun run dev
```

Open [the local login page](http://localhost:5173/login). The UI calls [the local gateway](http://localhost:8080/graphql). Migration and seed jobs should exit with code `0`. APIs, databases, workers and RabbitMQ should stay running.

Use the [local test accounts](services/account-service/README.md#shared-development-logins) to compare the member and administrator journeys. Keep those accounts out of public environments. Stop Vite with `Ctrl+C` and run `docker compose down` to stop the backend while retaining named volumes.

<details>
<summary>Optional Make shortcuts and troubleshooting</summary>

| Command | Purpose |
| --- | --- |
| `make help` / `make setup` | List targets or install dependencies |
| `make start` | Start the backend and run the web app in the foreground |
| `make backend` / `make frontend` | Start either side independently |
| `make status` / `make logs` | Inspect container status or follow logs |
| `make test` / `make build` | Check or build the project |
| `make stop` | Stop the stack |

If the UI cannot reach the backend, check `docker compose logs --tail=100 graphql-api account-api event-api booking-api`. If port 5173 is occupied, check for an existing dev server before starting another. See the [workstation guide](docs/development/README.md).

</details>

## Testing

Run from the repository root. Use a disposable local stack for browser journeys because they create and modify test records. Playwright can start Vite automatically.

| Check | Command |
| --- | --- |
| TypeScript and frontend tests | `bun run typecheck:web` then `bun run test:web` |
| Web production build | `bun run build:web` |
| Matching rules and optimizer | `go -C services/matchmaking-service test ./...` |
| Booking tests | `go -C services/booking-service test ./...` |
| Event browser journeys | `bun run test:e2e:install` then `bun run test:e2e:event` |
| GitOps policy | `go -C infrastructure/kubernetes/validation test ./...` |

The [Booking component tests](services/booking-service/README.md) need `BOOKING_TEST_DATABASE_URL` for the PostgreSQL scenarios. Review [browser test code](tests/e2e/browser/event-administration.spec.ts) and the [test strategy](docs/testing/README.md) for coverage and prerequisites.

## Repository guide

| Path | Start here for |
| --- | --- |
| [frontend/apps/web](frontend/apps/web/) | Member and administrator interfaces, [design guidelines](docs/design/README.md) |
| [services](services/) | Go APIs, background workers, domain logic and service migrations |
| [contracts](contracts/) | [REST](contracts/openapi/) and [RabbitMQ](contracts/asyncapi/) interfaces |
| [compose.yaml](compose.yaml) · [Makefile](Makefile) | Local orchestration and developer commands |
| [infrastructure](infrastructure/) | Terraform, Kubernetes, Argo CD, release scripts and monitoring |
| [.github/workflows](.github/workflows/) · [Jenkinsfile.linux](Jenkinsfile.linux) | [Branch protection and CI](.github/CI.md), pull request checks and the trusted staging release |
| [docs](docs/README.md) | [Architecture](docs/architecture/README.md), [deployment](docs/deployment/README.md), [decisions](docs/adr/), [security](docs/security/) and [runbooks](docs/runbooks/) |

**Contributing.** Read [AGENTS.md](AGENTS.md), the [handbook](docs/README.md), [architecture](docs/architecture/README.md), [implementation guide](docs/implementation/README.md) and the relevant component README. Use a focused branch such as `feat/event-search`, `fix/booking-capacity` or `docs/deployment-guide`. Follow the [change workflow](docs/change-management/README.md) and record verification and rollback steps in the [pull request](.github/pull_request_template.md).
