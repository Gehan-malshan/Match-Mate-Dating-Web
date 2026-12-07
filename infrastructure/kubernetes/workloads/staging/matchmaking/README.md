# Matchmaking staging deployment source

Phase 07 prepares `identity.yaml` with the namespace, separate application/migration ServiceAccounts, and scoped CSI SecretProviderClasses. This source is not yet registered with Argo CD and does not deploy the API. See [ADR-0018](../../../../../docs/adr/0018-staging-workload-secrets.md) and the [workload gate](../README.md).

Reserved for the independently deployed `matchmaking-service` image. Database owner: `matchmate_matchmaking`. Identity manifests exist, but no API Deployment or Argo CD Application is registered here yet.

Deterministic matching from confirmed Booking and current Account/Moderation facts. Require rule-version approval, consent, safety exclusions, and performance evidence before running live cohorts.

Before registration, satisfy the shared [workload gate](../README.md), verify the [service README](../../../../../services/matchmaking-service/README.md), and record rollout and rollback in a focused PR. Do not put secrets or credentials in this directory.
