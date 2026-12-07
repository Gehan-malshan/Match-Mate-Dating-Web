# ADR-0016: Restricted staging Argo CD bootstrap

- **Status:** Accepted and applied to staging
- **Date:** 2026-12-07
- **Owners:** Infrastructure/DevOps
- **Related change:** Staging GitOps Phase 5 bootstrap

## Context and options

Argo CD v3.6.4 is installed on EKS, but no Application or Git-managed Kubernetes resource exists. Jenkins publishes tested images to ECR; it does not deploy. A direct Jenkins-to-cluster deployment would require CI cluster credentials and bypass a reviewable desired-state change. The public monorepo can supply non-secret staging manifests without a repository credential.

## Decision

Bootstrap one self-managed root Application from the reviewed `main` branch. A dedicated AppProject permits only the MatchMate repository and the `argocd` namespace, with no cluster-scoped resources. The root owns its AppProject, itself, and one child Application. The child manages only a harmless ConfigMap to prove Git-to-cluster reconciliation. Apply the AppProject and root once after merging the same files to `main`. Enable self-healing; keep automatic pruning disabled. Terraform retains AWS resource ownership. Later broker/workload Applications require a separate reviewed project, namespace, IAM, and secrets design.

Phase 4 Git source preparation reserves separate platform and service folders outside the watched paths. These contain only readiness instructions until their dependency, identity, and runtime manifest designs are approved. A read-only PR check parses all Kubernetes YAML and rejects plaintext Secrets, wildcard AppProjects, the default Argo CD project, unsafe sources/targets, automatic pruning, and mutable ECR tags. This adds a pre-merge policy gate without changing the live bootstrap's scope.

Protect `main` with PR-only updates and the always-running `source-policy` check, including the repository administrator. Require the branch to be current and conversations resolved; prohibit force pushes and deletion. Zero human approvals avoid blocking the single maintainer, so this rule does **not** provide independent review. Raise the approval count when a second maintainer is available, and add service test gates as they become stable required checks.

## Consequences and rollback

The bootstrap does not deploy RabbitMQ, application services, ingress, or secrets. A public repo is readable by the Argo CD repository server; no Git credential is required. Administrators retain cluster-admin bootstrap access pending later RBAC narrowing. The Argo CD UI remains private through local port forwarding. If a Git change is bad, revert it on `main`; self-healing will restore the Git state. With pruning disabled, removal from Git will not automatically delete a live object. The root and child are stateless; removal still requires an explicit reviewed cleanup, not a blind prune or cluster destroy.

## Verification

Require server dry-run of all manifests, successful sync/health of root and child, Git revision equal to merged `main`, the expected ConfigMap in `argocd`, and no MatchMate workloads or unexpected cluster resources. Record observed evidence in the [runbook](../runbooks/argocd-staging.md).
