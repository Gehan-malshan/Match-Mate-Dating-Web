# Deployment and DevOps walkthrough

The [repository overview](../../README.md) follows a reservation through the application. This guide follows a release into AWS staging and explains how to verify it. The deployment record below covers the 22 December 2026 release.

[Current operations](../runbooks/spot-rebuild.md) · [Terraform source](../../infrastructure/terraform/README.md) · [Kubernetes source](../../infrastructure/kubernetes/README.md)

## AWS runtime topology

[![Traffic, delivery and monitoring paths for MatchMate on AWS](aws-architecture.png)](aws-architecture.png)

[Full resolution](aws-architecture.png) · [Vector source](aws-architecture.svg) · [Terraform environment](../../infrastructure/terraform/environments/staging/)

The application runs in ap-south-1 (Mumbai). Read the top of the diagram from left to right for browser traffic. The second row follows a release from a pull request to EKS. Terraform provisions AWS resources, and Argo CD reconciles Kubernetes resources from reviewed manifests.

## Network placement

[![The VPC has two public, two private and two database subnets across two zones](aws-network.png)](aws-network.png)

[Full resolution](aws-network.png) · [Vector source](aws-network.svg) · [Subnet definitions](../../infrastructure/terraform/environments/staging/main.tf) · [Route tables](../../infrastructure/terraform/modules/network/main.tf)

The zones are numbered in Terraform subnet order. The DB subnet group spans both zones. The deployment uses one database instance, with the specific subnet selected by RDS.

| Network boundary | First zone | Second zone |
| --- | --- | --- |
| Public | Jenkins Spot host with an outbound public IPv4 address, plus the shared NAT gateway and Elastic IP | Public subnet with the internet gateway route |
| Private application | Internal ALB, EKS network interfaces and the managed Spot worker | Internal ALB and EKS network interfaces |
| Database | First member of the DB subnet group | Second member of the same DB subnet group |

**Ingress.** Viewers use HTTPS. The [edge module](../../infrastructure/terraform/modules/edge/main.tf) gives CloudFront signed access to private S3 objects through Origin Access Control. For API paths, the VPC origin connects over HTTP to the internal ALB on port 80. Its security group can reach the [gateway NodePort](../../infrastructure/kubernetes/workloads/staging/graphql-gateway/service.yaml) on TCP 30080. The gateway serves port 8080. The target group checks /health/live.

**Egress.** Both private application route tables use the NAT gateway in public subnet 1 for internet access. The NAT gateway uses the VPC internet gateway. Jenkins uses the public subnet route directly. Its security group accepts no inbound traffic. The Systems Manager agent initiates the management connection. Both database route tables contain only the VPC-local route.

**Compute.** The Spot rebuild uses two m7i-flex.large instances. One runs Jenkins with a separate local agent and a retained encrypted 60 GiB volume. The other belongs to the EKS managed node group. Keeping the worker in the first Availability Zone allows a replacement to attach the existing EBS volumes. The private EKS API endpoint serves in-network access. Terraform restricts public API endpoint access to configured operator CIDRs. The [EKS module](../../infrastructure/terraform/modules/eks/main.tf) also defines VPC CNI, CoreDNS, kube-proxy, Metrics Server, Pod Identity and EBS CSI.

**Database.** The [RDS module](../../infrastructure/terraform/modules/postgres/main.tf) permits the EKS security group to reach PostgreSQL on TCP 5432, requires SSL and enables encrypted storage, deletion protection and one day of automated backup retention. Service-level database grants isolate the seven domains. The application and migration processes receive different credentials.

### Resource ownership

| AWS component | Purpose | Source |
|---|---|---|
| VPC, subnets, routes and security groups | Separate public edge connectivity, private workloads and databases | [Terraform modules](../../infrastructure/terraform/modules/) |
| NAT gateway | Outbound access from private network routes | [Network module](../../infrastructure/terraform/modules/network/) |
| EKS and EC2 workers | Kubernetes control plane and container compute | [EKS module](../../infrastructure/terraform/modules/eks/) |
| EC2 Jenkins | Build controller and agent on a Spot host with SSM-only management | [Jenkins runbook](../runbooks/jenkins-single-host.md) |
| ECR | Immutable application image versions and image scan evidence | [Registry module](../../infrastructure/terraform/modules/registry/) |
| RDS PostgreSQL | Seven service-owned logical databases on a private instance | [RDS runbook](../runbooks/rds-staging.md) |
| S3 and CloudFront | Private static hosting and public HTTPS delivery | [Frontend publisher](../../infrastructure/scripts/publish-frontend.sh) |
| S3 Terraform backend | Versioned infrastructure state and state locking, separate from website assets | [Terraform guide](../../infrastructure/terraform/README.md) |
| IAM and Secrets Manager | Scoped infrastructure/workload access and operational credentials | [Kubernetes guide](../../infrastructure/kubernetes/README.md) |
| Systems Manager | Private operator access and trusted release dispatch | [Release trigger](../../.github/workflows/staging-release-trigger.yml) |

## Request and data flow

The browser sends commands and queries to GraphQL. The gateway calls the owning service through REST/JSON. Each service repeats domain authorization and owns its database, credentials and migrations. Services do not join another service's database.

RabbitMQ carries completed business facts. Transactional outboxes protect critical database/event writes and inbox deduplication protects consumers. Booking owns capacity and confirmed seats. Event owns schedules, ticket configuration and publication state.

The practice events use the venue reservation flow with a zero price. A notice appears before booking. Booking snapshots the ticket terms, atomically consumes capacity and records confirmation without a payment redirect.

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

Publisher access is restricted to trusted main builds. Infrastructure provisioning and schema changes require their own plan and migration review.

### Frontend publication

The Jenkins [frontend publisher](../../infrastructure/scripts/publish-frontend.sh) builds with explicit staging flags, uploads immutable hashed assets first and publishes the HTML entry point last. Previous hashed assets remain available for rollback.

The web publisher and the GitOps rollout have separate verification steps. A frontend change can ship without changing a running backend image. Check the [AWS landing page](https://dnv6vo8dv7ehr.cloudfront.net/), reload a client route, then open an event and inspect the browser network response.

| Request | Destination | Cache behavior |
| --- | --- | --- |
| Landing page and client routes | CloudFront Function rewrites extensionless SPA paths to the S3 entry point | Default behavior bypasses caching |
| `/assets/*` | Versioned frontend files in the private website bucket | Managed optimized cache |
| `/graphql`, `/auth/*` and `/media/*` | CloudFront VPC origin to the ALB, gateway and service APIs | Caching disabled, viewer headers forwarded except Host |

### From a build to a running pod

The [publisher](../../infrastructure/scripts/publish-staging-images.sh) includes the first 12 characters of the Git revision and the Jenkins build number in the tag. [ECR Basic scanning](../../infrastructure/terraform/environments/staging/registry-scanning.tf) checks staging repositories on push. The operator reviews findings and selects the digest to promote.

For Booking, follow the [migration Job](../../infrastructure/kubernetes/workloads/staging/booking/migration-job.yaml), [API Deployment](../../infrastructure/kubernetes/workloads/staging/booking/deployment.yaml) and [workers](../../infrastructure/kubernetes/workloads/staging/booking/workers.yaml). Compare the images in those manifests with the archived Jenkins digests. After the explicit Argo CD sync, check Job completion, Deployment readiness and the image IDs of the running containers.

The [release trigger role](../../infrastructure/terraform/environments/staging/github-trigger.tf) trusts this repository’s main branch through GitHub OIDC. It reads the Jenkins instance reference from Parameter Store and invokes a fixed SSM document on that host. The Jenkins instance role has separate [image publication permissions](../../infrastructure/terraform/environments/staging/jenkins-publisher.tf). The controller runs zero executors and the agent connects over loopback. Argo CD reads the reviewed manifests independently of Jenkins.

### Infrastructure changes

The [infrastructure workflow](../../.github/workflows/staging-database-infrastructure.yml) checks formatting, validates Terraform and runs mock-provider tests for relevant changes. The [staging tests](../../infrastructure/terraform/environments/staging/tests/) check resource placement without provisioning AWS resources. An operator reviews the plan and applies approved changes separately from application releases.

The [Terraform backend](../../infrastructure/terraform/environments/staging/backend.tf) uses an encrypted S3 object with a native lock file. This bucket is separate from the CloudFront website bucket. State maps Terraform resources to AWS objects, and locking prevents concurrent writers from applying changes to the same state.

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

### Logs and metrics

[CloudWatch log groups for EKS](../../infrastructure/terraform/modules/eks/main.tf) retain API, audit, authenticator, controller manager and scheduler logs for 14 days. [RDS exports](../../infrastructure/terraform/modules/postgres/main.tf) retain PostgreSQL and upgrade logs for the same period. Use the relevant pod logs for individual service errors. Prometheus and Grafana show infrastructure metrics over time.

Useful read-only PromQL queries for the private monitoring UI include the following.

| Query | How to interpret it |
| --- | --- |
| `count by (job) (up == 0)` | Count failing scrape targets by job. Check service discovery if a target disappears entirely. |
| `increase(kube_pod_container_status_restarts_total[15m]) > 0` | Identify containers with restarts in the last 15 minutes. Inspect pod events and previous logs. |
| `kube_deployment_status_replicas_unavailable > 0` | Find Deployments with unavailable replicas during a rollout. Compare against the expected replica count. |

For a failed release, inspect the failing Jenkins stage and retained browser evidence first. For a failed rollout, inspect Argo application status, migration Jobs, Deployment events, pod readiness and scoped container logs. For a data issue, inspect the owning service and database. Do not paste credentials or member data into issue reports.

## Reproduce and verify

1. Follow [developer setup](../development/README.md) and start the local stack using the root Compose configuration.
2. Use [Terraform instructions](../../infrastructure/terraform/README.md) to configure the remote backend, review the plan and provision the approved staging topology.
3. Follow [rebuild operations](../runbooks/spot-rebuild.md) for database initialization, private Jenkins setup, workload identities, broker and monitoring bootstrap.
4. Build/test artifacts through the trusted pipeline and review the selected image digests before service sync.
5. Follow [Kubernetes operations](../../infrastructure/kubernetes/README.md) for migrations and application reconciliation.
6. Verify the public frontend, GraphQL, member session, booking and administrator flows.

Provisioning AWS resources incurs charges. Review compute, control plane, networking and retained storage costs before applying a plan.

## Rollback and evidence

Revert frontend or manifest changes through the reviewed repository workflow. Restore a previously verified frontend entry point or image digest while retaining assets and compatible schema. A code rollback cannot reverse destructive migrations or recreate deleted records. Follow the owning service's migration and backup runbook.

The free-ticket release passed 36 frontend tests and five browser journeys before deployment. The CloudFront check covered the updated bundle and mobile guest reservation page. CI browser tests used disposable data.

The [rebuild record](../runbooks/spot-rebuild.md) reports that Jenkins build 5 published nine immutable images and the frontend. At verification, all ten registered Argo CD applications were Synced and Healthy. Use the timestamps in that record when comparing it with a later release.

## Trace a release from source to runtime

| Checkpoint | Evidence to compare |
| --- | --- |
| Source | [Free reservation PR](https://github.com/Gehan-malshan/Match-Mate-Dating-Web/pull/77), [browser results](https://github.com/Gehan-malshan/Match-Mate-Dating-Web/actions/runs/51022386270) and [main dispatch](https://github.com/Gehan-malshan/Match-Mate-Dating-Web/actions/runs/51022386161) |
| Build | Match the Jenkins checkout revision with the intended main commit. Inspect the failed stage or the archived image digest list. |
| Backend promotion | For a backend change, compare the archived digest with the [Booking Deployment](../../infrastructure/kubernetes/workloads/staging/booking/deployment.yaml) or the affected service manifest. |
| Runtime | Compare Argo CD's synced revision against the **manifest commit**. Compare the pod image with the **application build digest**. These can come from different Git commits. |
| User experience | Check the affected route through CloudFront. For the free reservation release, verify the practice notice, free ticket wording and confirmation in the [browser tests](../../tests/e2e/browser/event-administration.spec.ts). |

A successful dispatch can coexist with a failed Jenkins test. A healthy Deployment can still serve an earlier image. Check each boundary before marking the release complete. Keep private dashboards, credential values and member records out of public reports.
