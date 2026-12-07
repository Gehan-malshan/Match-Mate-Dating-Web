# Kubernetes and GitOps

The applied staging EKS cluster hosts Argo CD, but application workloads and RabbitMQ are separate deployment slices. Terraform owns AWS infrastructure; Argo CD reconciles Kubernetes objects from reviewed `main` commits. See [ADR-0016](../../docs/adr/0016-staging-gitops-bootstrap.md) and the [bootstrap runbook](../../docs/runbooks/argocd-staging.md).

## Source layout

```text
argocd/apps/              Restricted AppProject, self-managed root Application, and bootstrap child Application
platform/bootstrap/        Harmless ConfigMap used to verify Git-to-cluster reconciliation
platform/rabbitmq/         Reserved messaging source; not registered
platform/secrets/          Reserved workload identity/secret source; not registered
platform/ingress/          Reserved HTTPS edge source; not registered
platform/observability/    Reserved telemetry source; not registered
workloads/staging/*/        Independent service source locations; not registered
validation/                Local and CI GitOps source policy
```

The root Application reads `argocd/apps` on `main` and owns itself, its AppProject, and the child Application. The child reads `platform/bootstrap`. Both are restricted to the `argocd` namespace. No service, broker, ingress, database, secret, or IAM permission is deployed by this bootstrap.

Phase 4 Git preparation is complete: the public repository needs no read credential, active versus inactive source paths are documented, all eight deployable backends have their own staging source locations, and the read-only GitHub workflow checks Kubernetes YAML and source policy. Phase 5's applied bootstrap remains unchanged. Runtime manifests, platform credentials, and child Application registration are later deployment slices; empty README-only locations are not deployable configurations.

The `main` branch is protected with PR, up-to-date `source-policy`, and resolved-conversation requirements, with no administrator bypass. Approval count is zero for the current single maintainer; require independent review when a second maintainer is available. This branch rule is a GitHub repository setting, not a Kubernetes manifest.

Run `go -C infrastructure/kubernetes/validation run . ..` from the repository root before proposing a GitOps change. The check rejects plaintext `Secret` objects, wildcard AppProject access, the default project, unsafe source targets, automatic prune, and mutable ECR image tags. CI repeats it on every PR without AWS or cluster credentials. A successful source check does not replace server dry-run or an application smoke test.

Apply the AppProject and root Application once, only after the same manifests exist on `main`. Leave automatic pruning disabled. Validate through server dry-run before applying; record observed Git revision, sync, and health in the runbook/PR. Do not put credentials in Git or a Kubernetes manifest.

