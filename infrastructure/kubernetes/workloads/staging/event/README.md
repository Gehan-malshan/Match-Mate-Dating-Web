# Event staging deployment source

Phase 07 prepares `identity.yaml` with the namespace, separate application/migration ServiceAccounts, and scoped CSI SecretProviderClasses. This source is not yet registered with Argo CD and does not deploy the API. See [ADR-0018](../../../../../docs/adr/0018-staging-workload-secrets.md) and the [workload gate](../README.md).

This slice uses the independently published `event-service` image and owns PostgreSQL database `matchmate_event`. Argo CD registration follows the reviewed rollout.

Event catalog, images, publication, and payment choice. Plan Account JWT verification, Booking registration reads, image persistence/backup, and publication safety gates.

Before registration, satisfy the shared [workload gate](../README.md), verify the [service README](../../../../../services/event-service/README.md), and record rollout and rollback in a focused PR. Do not put secrets or credentials in this directory.
The slice defines the private API, separate migration Job, and `event-outbox-relay`. See the [slice runbook](../../../../../docs/runbooks/staging-workload-rollout.md).
