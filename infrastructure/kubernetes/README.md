# Kubernetes and GitOps

Phase 07 source adds scoped namespace, ServiceAccount, and CSI `SecretProviderClass` manifests for the seven database owners. They remain inactive until registered by a reviewed child Application. Source validation now rejects cross-service database secret references, secret sync into Kubernetes Secrets, missing Pod Identity, and workload Kubernetes API token automount. The GraphQL gateway remains README-only.

The applied staging EKS cluster hosts Argo CD, but application workloads and RabbitMQ are separate deployment slices. Terraform owns AWS infrastructure; Argo CD reconciles Kubernetes objects from reviewed `main` commits. See [ADR-0016](../../docs/adr/0016-staging-gitops-bootstrap.md) and the [bootstrap runbook](../../docs/runbooks/argocd-staging.md).

## Source layout

```text
argocd/apps/              Restricted AppProject, self-managed root Application, and bootstrap child Application
platform/bootstrap/        Harmless ConfigMap used to verify Git-to-cluster reconciliation
platform/rabbitmq/         Private persistent staging broker source
platform/secrets/          Reserved workload identity/secret source; not registered
platform/ingress/          Reserved HTTPS edge source; not registered
platform/observability/    Reserved telemetry source; not registered
workloads/staging/*/        Independent service source locations; not registered
validation/                Local and CI GitOps source policy
```

The root Application reads `argocd/apps` on `main` and owns itself, its restricted bootstrap AppProject, the check child, and a dedicated messaging AppProject/child. The messaging child targets only `matchmate-messaging` and its explicit Namespace and StorageClass permissions. Credentials were bootstrapped outside Git; the broker and restore drill passed. The child now self-heals without automatic pruning. Terraform owns EBS CSI and its Pod Identity IAM role. See [broker operations](../../docs/runbooks/rabbitmq-staging.md). No MatchMate application service is registered yet.

Phase 4 Git preparation, Phase 5 bootstrap, and the Phase 6 broker slice are complete in staging. Workload source directories remain inactive. The read-only GitHub workflow checks Kubernetes YAML and source policy. No application service, ingress, or observability stack is deployed by the broker slice.

The `main` branch is protected with PR, up-to-date `source-policy`, and resolved-conversation requirements, with no administrator bypass. Approval count is zero for the current single maintainer; require independent review when a second maintainer is available. This branch rule is a GitHub repository setting, not a Kubernetes manifest.

Run `go -C infrastructure/kubernetes/validation run . ..` from the repository root before proposing a GitOps change. The check rejects plaintext `Secret` objects, wildcard AppProject access, the default project, unsafe source targets, automatic prune, and mutable ECR image tags. CI repeats it on every PR without AWS or cluster credentials. A successful source check does not replace server dry-run or an application smoke test.

Apply the AppProject and root Application once, only after the same manifests exist on `main`. Leave automatic pruning disabled. Validate through server dry-run before applying; record observed Git revision, sync, and health in the runbook/PR. Do not put credentials in Git or a Kubernetes manifest.

