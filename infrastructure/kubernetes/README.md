# Kubernetes and GitOps

The applied staging EKS cluster hosts Argo CD, but application workloads and RabbitMQ are separate deployment slices. Terraform owns AWS infrastructure; Argo CD reconciles Kubernetes objects from reviewed `main` commits. See [ADR-0016](../../docs/adr/0016-staging-gitops-bootstrap.md) and the [bootstrap runbook](../../docs/runbooks/argocd-staging.md).

## Bootstrap layout

```text
argocd/apps/              Restricted AppProject, self-managed root Application, and bootstrap child Application
platform/bootstrap/        Harmless ConfigMap used to verify Git-to-cluster reconciliation
```

The root Application reads `argocd/apps` on `main` and owns itself, its AppProject, and the child Application. The child reads `platform/bootstrap`. Both are restricted to the `argocd` namespace. No service, broker, ingress, database, secret, or IAM permission is deployed by this bootstrap.

Apply the AppProject and root Application once, only after the same manifests exist on `main`. Leave automatic pruning disabled. Validate through server dry-run before applying; record observed Git revision, sync, and health in the runbook/PR. Do not put credentials in Git or a Kubernetes manifest.

