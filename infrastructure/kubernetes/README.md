# Kubernetes and GitOps

Current rollout clarification — username registration is enabled after the completed Account/GraphQL promotion. The closed-registration instructions below describe the historical migration sequence. See the [deployment walkthrough](../../docs/deployment/README.md) for current scope.

ADR-0021 rollout: keep `GRAPHQL_REGISTRATION_ENABLED=false` while Account migration 3 and the new Account/gateway image digests are promoted. Verify private username signup/login and administrator password login, then enable the gateway flag and publish the frontend with `VITE_REGISTRATION_ENABLED=true`. Keep email delivery and online payment flags false. Roll back the registration flags before images; do not reverse migration 3 after email-free accounts are created.

Staging promotion revision: pin Account image digest `75fc1383…` in its migration Job and API Deployment and gateway digest `97ad7a46…` in its Deployment, then set the gateway registration flag true. Sync the Account child first and confirm migration 3 and rollout readiness. Sync the gateway child second. The frontend publisher remains off until a private GraphQL username signup/admin login smoke test succeeds. Argo children are manual; merely merging these manifests does not apply them. A failed Account migration stops before public registration opens.

The current Spot rebuild deploys Account, Moderation, Event, Booking, Matchmaking and GraphQL through registered Argo CD children. Private RabbitMQ and the pinned Prometheus/Grafana chart are healthy. Payment and SMTP-dependent Notification sources remain inactive by owner choice. See the [current rebuild runbook](../../docs/runbooks/spot-rebuild.md); the previous Phase 07 rollout runbook is historical.

The staging GraphQL runtime ConfigMap closes registration, email-link requests, and online payments. The matching frontend build flags are set by `infrastructure/scripts/publish-frontend.sh`; release checks must compare both sets before publishing. Venue reservations and existing verified-member sign-in remain enabled. Do not reopen these gates until the corresponding provider, operational, and security checks pass.

The applied staging EKS cluster hosts Argo CD, but application workloads and RabbitMQ are separate deployment slices. Terraform owns AWS infrastructure; Argo CD reconciles Kubernetes objects from reviewed `main` commits. See [ADR-0016](../../docs/adr/0016-staging-gitops-bootstrap.md) and the [bootstrap runbook](../../docs/runbooks/argocd-staging.md).

## Source layout

```text
argocd/apps/              Restricted AppProject, self-managed root Application, and bootstrap child Application
platform/bootstrap/        Harmless ConfigMap used to verify Git-to-cluster reconciliation
platform/rabbitmq/         Private persistent staging broker source
platform/secrets/          Reserved workload identity/secret source; not registered
platform/ingress/          Edge guide; Terraform owns CloudFront and private ALB
platform/observability/    Registered pinned monitoring Helm wrapper
workloads/staging/*/        Six registered slices; Payment/Notification inactive
validation/                Local and CI GitOps source policy
```

The root Application reads `argocd/apps` on `main` and registers scoped child projects for the selected workloads, messaging and monitoring. RabbitMQ and bootstrap self-heal without automatic pruning. Workload and monitoring syncs are operator-reviewed. Credentials are outside Git. Terraform owns EBS CSI and Pod Identity. Historical broker restore evidence must be repeated for the new environment before claiming a verified current restore.

The former Phase 4-6 records below describe bootstrap gates. The rebuilt environment has since deployed the six selected slices and monitoring, with a Terraform-owned public HTTPS edge. The source-policy workflow still checks every PR without AWS credentials. Main-only image builds and reviewed GitOps promotions remain separate steps.

The `main` branch is protected with PR, up-to-date `source-policy`, and resolved-conversation requirements, with no administrator bypass. Approval count is zero for the current single maintainer; require independent review when a second maintainer is available. This branch rule is a GitHub repository setting, not a Kubernetes manifest.

Run `go -C infrastructure/kubernetes/validation run . ..` from the repository root before proposing a GitOps change. The check rejects plaintext `Secret` objects, wildcard AppProject access, the default project, unsafe source targets, automatic prune, and mutable ECR image tags. CI repeats it on every PR without AWS or cluster credentials. A successful source check does not replace server dry-run or an application smoke test.

Apply the AppProject and root Application once, only after the same manifests exist on `main`. Leave automatic pruning disabled. Validate through server dry-run before applying; record observed Git revision, sync, and health in the runbook/PR. Do not put credentials in Git or a Kubernetes manifest.

