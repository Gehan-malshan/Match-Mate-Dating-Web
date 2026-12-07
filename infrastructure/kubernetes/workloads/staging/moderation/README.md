# Moderation staging deployment source

Phase 07 prepares `identity.yaml` with the namespace, separate application/migration ServiceAccounts, and scoped CSI SecretProviderClasses. This source is not yet registered with Argo CD and does not deploy the API. See [ADR-0018](../../../../../docs/adr/0018-staging-workload-secrets.md) and the [workload gate](../README.md).

Reserved for the independently deployed `moderation-service` image. Database owner: `matchmate_moderation`. Identity manifests exist, but no API Deployment or Argo CD Application is registered here yet.

Authoritative safety actions, appeals, and private effective-state reads. Plan strict service authentication, safety outage behavior, privacy-safe events, and audited operator access.

Before registration, satisfy the shared [workload gate](../README.md), verify the [service README](../../../../../services/moderation-service/README.md), and record rollout and rollback in a focused PR. Do not put secrets or credentials in this directory.
