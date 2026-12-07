# Account/Profile staging deployment source

Phase 07 prepares `identity.yaml` with the namespace, separate application/migration ServiceAccounts, and scoped CSI SecretProviderClasses. This source is not yet registered with Argo CD and does not deploy the API. See [ADR-0018](../../../../../docs/adr/0018-staging-workload-secrets.md) and the [workload gate](../README.md).

Reserved for the independently deployed `account-service` image. Database owner: `matchmate_account`. Identity manifests exist, but no API Deployment or Argo CD Application is registered here yet.

Identity, sessions, verified profiles, and private preferences. Plan secure JWT keys, Notification security-mail route, and authoritative Moderation checks before runtime rollout.

Before registration, satisfy the shared [workload gate](../README.md), verify the [service README](../../../../../services/account-service/README.md), and record rollout and rollback in a focused PR. Do not put secrets or credentials in this directory.
