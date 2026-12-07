# Staging Argo CD bootstrap and operations

**Owner:** Infrastructure/DevOps
**Scope:** EKS `matchmate-staging`, region `ap-south-1`, Argo CD `v3.6.4`

## Current scope

The Phase 5 bootstrap manages a restricted AppProject, a self-managed root Application, a child Application, and one non-sensitive ConfigMap in `argocd`. Phase 6 adds a separate restricted RabbitMQ AppProject and child Application. MatchMate application workloads are **not** part of this bootstrap. See [ADR-0016](../adr/0016-staging-gitops-bootstrap.md) and [broker operations](rabbitmq-staging.md).

Phase 4 Git source preparation reserves independent platform and service locations outside the active Argo CD paths. README-only locations do not deploy. The PR source-policy workflow runs on every PR with read-only repository access and no AWS credentials. Keep executable child Application YAML out of `argocd/apps/` until a reviewed platform/workload slice is ready. See the [Kubernetes source guide](../../infrastructure/kubernetes/README.md).

The public repository's `main` branch now requires PRs, an up-to-date passing `source-policy` check, resolved conversations, and no admin bypass. Zero approving reviews are required while this is a single-maintainer project; this is a review record and CI gate, not independent human approval. Force pushes and branch deletion are disabled. Confirm the rule through the GitHub API before relying on it. Do not change Argo CD's tracked branch or bypass the rule to repair an incident without an explicit reviewed recovery plan.

**Applied evidence (2026-12-07):** PR #33 merged the bootstrap manifests to `main`; PRs #34 and #35 removed redundant `directory.recurse: false` from the self-managed root and child after Argo CD normalized that field and repeatedly reported drift. EKS server dry-run accepted all four manifests. The restricted AppProject and root Application were then applied once. Argo CD created the child and ConfigMap. Both Applications reported `Synced` and `Healthy` at main commit `3891b84dc816b6c2d3f28f909639578073f141e3`; all three root resources were `Synced`. A controlled patch of the non-sensitive ConfigMap returned to its Git value, and both Applications remained `Synced` and `Healthy`. Only Argo CD and `kube-system` pods were present; no broker or MatchMate workload was deployed.

## Access and bootstrap

Use AWS profile `matchmate-terraform-staging`. Verify `aws sts get-caller-identity`, refresh kubeconfig with `aws eks update-kubeconfig --name matchmate-staging --region ap-south-1 --profile matchmate-terraform-staging`, and require two Ready nodes plus healthy Argo CD pods. If `kubectl` times out, compare your public IP with the EKS `/32` allowlist in the ignored Terraform input; change it only through a reviewed Terraform plan. Never widen access to `0.0.0.0/0`.

After merging the GitOps files to `main`, from the repository root:

```powershell
kubectl apply --dry-run=server -f infrastructure/kubernetes/argocd/apps/project.yaml
kubectl apply --dry-run=server -f infrastructure/kubernetes/argocd/apps/root.yaml
kubectl apply --dry-run=server -f infrastructure/kubernetes/argocd/apps/bootstrap.yaml
kubectl apply --dry-run=server -f infrastructure/kubernetes/platform/bootstrap/configmap.yaml
kubectl apply -f infrastructure/kubernetes/argocd/apps/project.yaml
kubectl apply -f infrastructure/kubernetes/argocd/apps/root.yaml
kubectl get applications,appprojects -n argocd
kubectl get configmap matchmate-staging-gitops-check -n argocd
```

The child Application and ConfigMap are created by Argo CD, not by the operator. The root targets `main`; local edits on `gehan` cannot deploy until reviewed and merged.

## Verification and routine workflow

Check `kubectl get applications -n argocd -o wide`. Both Applications must report `Synced` and `Healthy`. Inspect their `status.sync.revision` and confirm it matches `git ls-remote origin refs/heads/main`. Check `kubectl describe application <name> -n argocd` for repository or permission errors. No service or broker should appear in `kubectl get pods -A` from this bootstrap.

For each later deployment: change manifests on `gehan`, validate, open a PR with before/after and rollback details, merge to `main`, observe Argo CD sync, then run workload smoke tests. Jenkins builds ECR images but does not apply Kubernetes objects. Reference an immutable image digest in the reviewed manifest. Do not store credentials in Git.

Keep the Argo CD UI private: `kubectl port-forward -n argocd svc/argocd-server 18090:443`, then use `https://localhost:18090`. Rotate/remove the initial admin password secret after first login. Plan SSO/RBAC before a wider team uses the UI.

## Failure and rollback

- `Unknown`/repository error: inspect repo-server logs, the repo URL, `main` branch, and GitHub reachability from private workers.
- `OutOfSync`: inspect the diff and project destination/source restrictions. Do not force sync past an authorization error.
- `Degraded`: inspect Application conditions, events, and child resources. `Synced` alone does not prove service health.
- Bad Git revision: revert the manifest change on `main`; Argo CD reconciles back to the reviewed state. Automatic prune is disabled, so deleted files leave live resources for explicit cleanup.
- Control-plane or Argo CD outage: investigate EKS nodes, Argo CD pods, and repository access before altering desired state. Existing workloads continue running, but reconciliation stops.

Do not delete the `argocd` namespace or Terraform EKS resources as a troubleshooting shortcut.
