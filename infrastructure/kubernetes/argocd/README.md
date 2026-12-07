# Argo CD application registration

`apps/` is an **active** source path watched by `matchmate-staging-root` on reviewed `main` commits. It contains Kubernetes YAML only; do not put README, credentials, unfinished Application definitions, or an unreviewed chart reference directly in that folder. A merged YAML file in `apps/` can create a live Application in EKS.

The bootstrap AppProject permits this repository and the `argocd` namespace only. It does not authorize service workloads. Before registering a new child Application, review a separate AppProject with an exact repository, destination namespace, and allowed resource kinds; create the destination namespace and required AWS dependencies through their documented owner. Keep cluster-scoped permissions and automated pruning off unless explicitly reviewed. The new child must point to a populated, validated source path, a pinned revision or reviewed `main`, and the in-cluster API server. Confirm image digest, service identity, secret delivery, health checks, and rollback plan before merge.

The [runbook](../../../docs/runbooks/argocd-staging.md) covers the current bootstrap and verification. Jenkins publishes images; it does not register or deploy Applications.
