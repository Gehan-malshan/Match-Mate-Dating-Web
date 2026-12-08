# Notification staging deployment source

Phase 07 prepares `identity.yaml` with the namespace, separate application/migration ServiceAccounts, and scoped CSI SecretProviderClasses. This source is not yet registered with Argo CD and does not deploy the API. See [ADR-0018](../../../../../docs/adr/0018-staging-workload-secrets.md) and the [workload gate](../README.md).

This slice uses the independently published `notification-service` image and owns PostgreSQL database `matchmate_notification`. Argo CD registration follows the reviewed rollout.

Member feed and message delivery from minimum-safe events. Require broker redelivery checks, scoped SMTP credentials, verified sender, and delivery recovery evidence before real email.

Before registration, satisfy the shared [workload gate](../README.md), verify the [service README](../../../../../services/notification-service/README.md), and record rollout and rollback in a focused PR. Do not put secrets or credentials in this directory.
The slice defines the private API, separate migration Job, and `notification-consumer`, `notification-worker`. See the [slice runbook](../../../../../docs/runbooks/staging-workload-rollout.md).
