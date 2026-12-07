# Notification staging deployment source

Phase 07 prepares `identity.yaml` with the namespace, separate application/migration ServiceAccounts, and scoped CSI SecretProviderClasses. This source is not yet registered with Argo CD and does not deploy the API. See [ADR-0018](../../../../../docs/adr/0018-staging-workload-secrets.md) and the [workload gate](../README.md).

Reserved for the independently deployed `notification-service` image. Database owner: `matchmate_notification`. Identity manifests exist, but no API Deployment or Argo CD Application is registered here yet.

Member feed and message delivery from minimum-safe events. Require broker redelivery checks, scoped SMTP credentials, verified sender, and delivery recovery evidence before real email.

Before registration, satisfy the shared [workload gate](../README.md), verify the [service README](../../../../../services/notification-service/README.md), and record rollout and rollback in a focused PR. Do not put secrets or credentials in this directory.
