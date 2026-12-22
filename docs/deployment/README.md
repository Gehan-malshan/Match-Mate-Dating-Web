# Deployment and DevOps walkthrough

This guide explains the MatchMate deployment for reviewers, recruiters and contributors. It describes source-backed implementation and the staging release verified on 22 December 2026. It is not a fresh cloud inventory or a claim of complete production readiness.

[Project overview](../../README.md) · [Current operations](../runbooks/spot-rebuild.md) · [Terraform source](../../infrastructure/terraform/README.md) · [Kubernetes source](../../infrastructure/kubernetes/README.md)

## What the project demonstrates

The engineering work spans a Go service architecture, a unified React application, container builds, infrastructure as code, CI checks, private cloud access, reviewed GitOps rollout and infrastructure monitoring. The source and verification references below let a reviewer inspect these claims directly.

Members create accounts, explore profiles and events, and reserve seats. Administrators manage events and registrations. Matchmaking uses deterministic eligibility, scoring and pairing. Payment and Notification implementations exist, but provider availability and deployed service scope must be assessed separately.

## AWS runtime topology

```mermaid
flowchart TB
    Internet[Browser] --> Vercel[Vercel frontend]
    Internet --> CF[CloudFront HTTPS edge]
    Vercel -->|Same-origin GraphQL proxy| CF
    CF --> S3[Private S3 frontend bucket]
    subgraph VPC[AWS VPC]
        ALB[Private application load balancer]
        subgraph EKS[EKS private worker - one zone]
            GW[GraphQL gateway]
            Services[Account Event Booking Moderation Matchmaking]
            Broker[RabbitMQ with persistent storage]
            Monitoring[Prometheus Grafana Alertmanager]
        end
        RDS[Private Single-AZ RDS PostgreSQL]
        CI[Private Spot EC2 Jenkins host]
        NAT[NAT gateway for private outbound access]
        ALB --> GW
        GW -->|REST JSON| Services
        Services <--> Broker
        Services --> RDS
    end
    CF -->|CloudFront VPC origin| ALB
    CI -->|Publish artifacts| ECR[Amazon ECR]
    ECR -->|Image pulls| EKS
    Secrets[AWS Secrets Manager] -->|Scoped secret access| EKS
```

The EKS managed control plane uses subnets across two zones. Application compute is one managed Spot worker in one zone. Jenkins uses separate EC2 compute. Single-AZ RDS and a single broker prioritize a small learning environment over availability. Spot interruptions can interrupt the application or CI.

The diagram shows logical responsibilities. It does not imply that services share database credentials or that all traffic passes through the NAT gateway.

| AWS component | Purpose | Source |
|---|---|---|
| VPC, subnets, routes and security groups | Separate public edge connectivity, private workloads and databases | [Terraform modules](../../infrastructure/terraform/modules/) |
| NAT gateway | Outbound access from private network routes | [Network module](../../infrastructure/terraform/modules/network/) |
| EKS and EC2 workers | Kubernetes control plane and container compute | [EKS module](../../infrastructure/terraform/modules/eks/) |
| EC2 Jenkins | Trusted build controller and agent process on a private Spot host | [Jenkins runbook](../runbooks/jenkins-ec2-controller.md) |
| ECR | Immutable application image versions and image scan evidence | [Registry module](../../infrastructure/terraform/modules/registry/) |
| RDS PostgreSQL | Seven service-owned logical databases on a private instance | [RDS runbook](../runbooks/rds-staging.md) |
| S3 and CloudFront | Private static hosting and public HTTPS delivery | [Frontend publisher](../../infrastructure/scripts/publish-frontend.sh) |
| S3 Terraform backend | Versioned infrastructure state and state locking, separate from website assets | [Terraform guide](../../infrastructure/terraform/README.md) |
| IAM and Secrets Manager | Scoped infrastructure/workload access and operational credentials | [Kubernetes guide](../../infrastructure/kubernetes/README.md) |
| Systems Manager | Private operator access and trusted release dispatch | [Release trigger](../../.github/workflows/staging-release-trigger.yml) |

## Request and data flow

The browser sends commands and queries to GraphQL. The gateway calls the owning service through REST/JSON. Each service repeats domain authorization and owns its database, credentials and migrations. Services do not join another service's database.

RabbitMQ carries completed business facts. Transactional outboxes protect critical database/event writes and inbox deduplication protects consumers. Booking owns capacity and confirmed seats. Event owns schedules, ticket configuration and publication state.

An event can use venue payment, online payment or both in the implementation. The current staging release keeps online payments disabled. The populated practice events are free, open for reservations, and retain a short notice before booking. Existing booking amounts are immutable snapshots.

## CI and release workflow

```mermaid
sequenceDiagram
    participant Dev as Developer
    participant Git as GitHub
    participant Actions as GitHub Actions
    participant Jenkins as EC2 Jenkins
    participant ECR as ECR
    participant Argo as Argo CD
    participant K8s as Kubernetes
    Dev->>Git: Open pull request
    Git->>Actions: Run applicable checks
    Actions-->>Git: Policy, service and browser results
    Dev->>Git: Merge reviewed changes to main
    Git->>Actions: Trigger main release
    Actions->>Jenkins: OIDC-authorized SSM dispatch
    Jenkins->>Jenkins: Typecheck, frontend tests, Go tests and browser tests
    Jenkins->>ECR: Publish immutable images
    Jenkins->>Jenkins: Publish frontend assets to S3
    Dev->>Git: Review and commit selected image digests
    Argo->>Git: Read desired manifests
    Dev->>Argo: Approve service sync
    Argo->>K8s: Reconcile workload configuration
    K8s->>ECR: Pull selected images
    K8s-->>Dev: Readiness and rollout evidence
```

1. Pull requests run checks selected by workflow path filters. Inspect the [workflow definitions](../../.github/workflows/), especially Event browser E2E and staging source policy.
2. A qualifying main change triggers [OIDC/SSM dispatch](../../.github/workflows/staging-release-trigger.yml). Documentation-only changes do not automatically trigger that release workflow.
3. [Jenkinsfile.linux](../../Jenkinsfile.linux) checks tools, installs locked Bun dependencies, typechecks/tests/builds the frontend, runs Go tests and administrator bootstrap database tests, then runs browser journeys.
4. The trusted publisher produces ECR images and artifact records. ECR publication alone does not update a running Deployment.
5. Review image scan results and commit selected digests in GitOps manifests. Application child syncs are explicit. See [Argo configuration](../../infrastructure/kubernetes/argocd/).
6. Confirm migrations, ready replicas and the required browser journey after rollout. A green dispatch workflow only proves the dispatch succeeded.

The Jenkins controller has zero executors. Its agent runs on the same EC2 host, making the host one trust domain for trusted code. Publisher access is restricted to main. Infrastructure provisioning and schema changes require their own plan and migration review.

### Frontend publication

The Jenkins [frontend publisher](../../infrastructure/scripts/publish-frontend.sh) builds with explicit staging flags, uploads immutable hashed assets first and publishes the HTML entry point last. Previous hashed assets remain available for rollback.

Vercel builds the unified frontend from the repository and proxies GraphQL to the same staged backend. Its build variables and deployment lifecycle are separate from S3 publication. See [Vercel setup and verification](../runbooks/vercel-staging.md).

A frontend-only release does not require replacing backend containers. Verify both sites independently.

## Secrets and network access

Operational credentials belong in AWS Secrets Manager or their approved private bootstrap path. They do not belong in Git, Terraform inputs containing secret values, build artifacts or screenshots. Database application and migration roles are separate and scoped to their owning database.

Workload identity and secret-provider configuration are managed by infrastructure. Some platform credentials are bootstrapped into referenced Kubernetes Secrets. See [observability bootstrap](../../infrastructure/scripts/bootstrap-observability.ps1) for the dashboard example. Secret references and permissions are evidence of the design. Secret values are not portfolio evidence.

GitHub uses short-lived OIDC credentials for the narrowly scoped main release trigger. Jenkins and dashboards stay private. Operators use SSM tunnels or loopback Kubernetes port-forwarding, as documented in the [rebuild runbook](../runbooks/spot-rebuild.md). Member account records are stored in Account PostgreSQL, not as one Secrets Manager entry per member.

## Monitoring and troubleshooting

```mermaid
flowchart LR
    Nodes[Node metrics] --> Prom[Prometheus]
    State[Kubernetes resource state] --> Prom
    Kubelet[Kubelet metrics] --> Prom
    Prom --> Grafana[Private Grafana dashboards]
    Prom --> Alertmanager[Private Alertmanager]
    Future[Application instrumentation - further work]
```

The [observability chart](../../infrastructure/kubernetes/platform/observability/README.md) uses a pinned kube-prometheus-stack dependency. Source configures one Prometheus, Grafana and Alertmanager, private ClusterIP access, encrypted retained EBS volumes, 24-hour metric retention and a 30-second scrape interval.

| Question | Useful evidence |
|---|---|
| Is the worker under pressure? | Node CPU, memory and disk metrics |
| Are workloads healthy? | Pod readiness, restart counts and resource state |
| Are desired replicas available? | Deployment desired versus available replicas |
| Is storage filling? | Exposed filesystem and volume usage metrics |
| Is monitoring collecting data? | Prometheus discovered target health and scrape status |

The rebuild verification recorded 13 discovered targets up and healthy Grafana storage. That is historical verification, not a continuously updated availability claim. Capture current dashboard timestamps and target state when presenting new evidence.

Managed control-plane scheduler, etcd and controller-manager scrapes are disabled. CoreDNS scrape resources are disabled. Full application request/error/latency instrumentation, distributed tracing and external alert delivery remain further work. Installing Grafana does not prove these capabilities.

For a failed release, inspect the failing Jenkins stage and retained browser evidence first. For a failed rollout, inspect Argo application status, migration Jobs, Deployment events, pod readiness and scoped container logs. For a data issue, inspect the owning service and database. Do not paste credentials or member data into issue reports.

## Reproduce and verify

1. Follow [developer setup](../development/README.md) and start the local stack using the root Compose configuration.
2. Use [Terraform instructions](../../infrastructure/terraform/README.md) to configure the remote backend, review the plan and provision the approved staging topology.
3. Follow [rebuild operations](../runbooks/spot-rebuild.md) for database initialization, private Jenkins setup, workload identities, broker and monitoring bootstrap.
4. Build/test artifacts through the trusted pipeline and review the selected image digests before service sync.
5. Follow [Kubernetes operations](../../infrastructure/kubernetes/README.md) for migrations and application reconciliation.
6. Verify the public frontend, GraphQL, member session, booking and administrator flows. Keep provider activation separate.

Provisioning AWS resources incurs charges. This guide documents the existing environment, and does not promise a free deployment.

## Rollback and evidence

Revert frontend or manifest changes through the reviewed repository workflow. Restore a previously verified frontend entry point or image digest while retaining assets and compatible schema. A code rollback cannot reverse destructive migrations or recreate deleted records. Follow the owning service's migration and backup runbook.

The free-ticket release passed 36 frontend tests and five browser journeys before deployment. Vercel and CloudFront were checked for the updated bundle and mobile guest reservation page. CI browser tests used disposable data. These checks do not certify every live service journey.

The [rebuild runbook](../runbooks/spot-rebuild.md) records remaining recovery, instrumentation and provider gates. Historical retired-environment restores must not be presented as restore evidence for the replacement environment.

## Portfolio evidence to capture

| Screenshot | What to explain |
|---|---|
| Application event and booking pages | Working product and member flow |
| Successful Jenkins stage view | Checks performed before artifact publication |
| ECR tag/digest and matching Deployment image | Artifact traceability |
| Argo CD application and service resource tree | Desired state, sync and health |
| EKS workloads and replicas | Running container topology |
| Grafana node/workload panels and Prometheus targets | Actual infrastructure monitoring coverage |
| Passing Playwright report | Repeatable user journey validation |
| Terraform source and a reviewed non-destructive plan | Infrastructure ownership and review |

Use fictional member data. Hide credentials, tokens, cookies, personal records and unnecessary account/network identifiers. Do not manufacture screenshots, successful states, approvals or performance figures. No screenshots are attached by this documentation change.
