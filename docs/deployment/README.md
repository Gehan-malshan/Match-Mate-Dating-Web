# Deployment and DevOps walkthrough

The [repository overview](../../README.md) follows a reservation through the application. This guide follows a release into AWS staging and explains how to verify it. The deployment record below covers the 22 December 2026 release.

[Current operations](../runbooks/spot-rebuild.md) · [Terraform source](../../infrastructure/terraform/README.md) · [Kubernetes source](../../infrastructure/kubernetes/README.md)

## AWS runtime topology

```mermaid
flowchart TB
    Web["Vercel"] -->|GraphQL| CF["CloudFront"]
    Browser["Browser"] --> Web
    Browser --> CF
    CF -->|Static assets| S3["Private S3"]
    CF -->|VPC origin| ALB["Internal ALB in VPC"]
    ALB --> GW["GraphQL gateway"]
    GW -->|REST / JSON| Services["Go services on EKS"]
    Services --> DB[("RDS PostgreSQL")]
    Services --> MQ["RabbitMQ on EBS"]
    Services -->|Outbound internet| NAT["NAT gateway"]
    classDef privateNode fill:#e0f2fe,stroke:#0284c7,color:#0c4a6e
    class ALB,GW,Services,DB,MQ privateNode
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
    participant Git as GitHub
    participant CI as Jenkins
    participant E as ECR
    participant A as Argo CD
    participant K as EKS
    Git->>CI: Dispatch via SSM
    CI->>CI: Test and build
    CI->>E: Publish images
    E-->>CI: Record digests
    Note over Git,E: Review scans and merge pinned digests
    A->>Git: Read manifests
    Note over A,K: Operator sync
    A->>K: Apply revision
    K->>E: Pull by digest
    K-->>A: Report health
```

1. Pull requests run checks selected by workflow path filters. Inspect the [workflow definitions](../../.github/workflows/), especially Event browser E2E and staging source policy.
2. A qualifying main change triggers [OIDC/SSM dispatch](../../.github/workflows/staging-release-trigger.yml). Documentation-only changes do not automatically trigger that release workflow.
3. [Jenkinsfile.linux](../../Jenkinsfile.linux) checks tools, installs locked Bun dependencies, typechecks/tests/builds the frontend, runs Go tests and administrator bootstrap database tests, then runs browser journeys.
4. The [trusted publisher](../../infrastructure/scripts/publish-staging-images.sh) builds nine images for the seven services, gateway and workload launcher. It tags each with the Git revision and build number. Staging runs a subset of those images.
5. Review image scan results and commit selected digests in GitOps manifests. Application child syncs are explicit. See [Argo configuration](../../infrastructure/kubernetes/argocd/).
6. Confirm migrations, ready replicas and the affected browser journey after rollout. Bootstrap and RabbitMQ can self-heal without automatic pruning. Application and monitoring syncs require operator review.

The Jenkins controller has zero executors. Its agent runs on the same EC2 host, making the host one trust domain for trusted code. Publisher access is restricted to main. Infrastructure provisioning and schema changes require their own plan and migration review.

### Frontend publication

The Jenkins [frontend publisher](../../infrastructure/scripts/publish-frontend.sh) builds with explicit staging flags, uploads immutable hashed assets first and publishes the HTML entry point last. Previous hashed assets remain available for rollback.

Vercel builds the unified frontend from the repository and proxies GraphQL to the same staged backend. Its build variables and deployment lifecycle are separate from S3 publication. See [Vercel setup and verification](../runbooks/vercel-staging.md).

A frontend-only release does not require replacing backend containers. Verify both sites independently.

## Secrets and network access

Operational credentials belong in AWS Secrets Manager or their approved private bootstrap path. They do not belong in Git, Terraform inputs containing secret values, build artifacts or screenshots. Database application and migration roles are separate and scoped to their owning database.

Workload identity and secret-provider configuration are managed by infrastructure. Some platform credentials are bootstrapped into referenced Kubernetes Secrets. See [observability bootstrap](../../infrastructure/scripts/bootstrap-observability.ps1) for the dashboard example. The [database identity decision](../adr/0018-staging-workload-secrets.md) and [runtime identity decision](../adr/0019-staging-runtime-secrets.md) describe how each pod receives its own credentials.

GitHub uses short-lived OIDC credentials for the narrowly scoped main release trigger. Jenkins and dashboards stay private. Operators use SSM tunnels or loopback Kubernetes port-forwarding, as documented in the [rebuild runbook](../runbooks/spot-rebuild.md). Member account records are stored in Account PostgreSQL, not as one Secrets Manager entry per member.

## Monitoring and troubleshooting

```mermaid
flowchart LR
    Nodes[Node metrics] --> Prom[Prometheus]
    State[Kubernetes resource state] --> Prom
    Kubelet[Kubelet metrics] --> Prom
    Prom --> Grafana[Private Grafana dashboards]
    Prom --> Alertmanager[Private Alertmanager]
```

The [observability chart](../../infrastructure/kubernetes/platform/observability/README.md) uses a pinned kube-prometheus-stack dependency. Source configures one Prometheus, Grafana and Alertmanager, private ClusterIP access, encrypted retained EBS volumes, a 24-hour retention window capped at 2 GB and 30-second scrape and rule evaluation intervals.

| Question | Useful evidence |
|---|---|
| Is the worker under pressure? | Node CPU, memory and disk metrics |
| Are workloads healthy? | Pod readiness, restart counts and resource state |
| Are desired replicas available? | Deployment desired versus available replicas |
| Is storage filling? | Exposed filesystem and volume usage metrics |
| Is monitoring collecting data? | Prometheus discovered target health and scrape status |

The rebuild verification recorded 13 discovered targets up and healthy Grafana storage. For current health, compare target counts with the services discovered at the time of inspection.

Managed control-plane scheduler, etcd and controller-manager scrapes are disabled. CoreDNS scrape resources are disabled. Full application request/error/latency instrumentation, distributed tracing and external alert delivery remain further work.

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

## Trace a release from source to runtime

| Checkpoint | Evidence to compare |
| --- | --- |
| Source | [Free reservation PR](https://github.com/Gehan-malshan/Match-Mate-Dating-Web/pull/77), [browser results](https://github.com/Gehan-malshan/Match-Mate-Dating-Web/actions/runs/51022386270) and [main dispatch](https://github.com/Gehan-malshan/Match-Mate-Dating-Web/actions/runs/51022386161) |
| Build | Match the Jenkins checkout revision with the intended main commit. Inspect the failed stage or the archived image digest list. |
| Backend promotion | For a backend change, compare the archived digest with the [Booking Deployment](../../infrastructure/kubernetes/workloads/staging/booking/deployment.yaml) or the affected service manifest. |
| Runtime | Compare Argo CD's synced revision against the **manifest commit**. Compare the pod image with the **application build digest**. These can come from different Git commits. |
| User experience | Check the changed page on each public origin. For the free reservation release, verify the practice notice, free ticket wording and confirmation in the [browser tests](../../tests/e2e/browser/event-administration.spec.ts). |

A successful dispatch can coexist with a failed Jenkins test. A healthy Deployment can still serve an earlier image. Check each boundary before marking the release complete. Keep private dashboards, credential values and member records out of public reports.
