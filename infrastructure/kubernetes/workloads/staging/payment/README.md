# Payment staging deployment source

Phase 07 prepares `identity.yaml` with the namespace, separate application/migration ServiceAccounts, and scoped CSI SecretProviderClasses. This source is not yet registered with Argo CD and does not deploy the API. See [ADR-0018](../../../../../docs/adr/0018-staging-workload-secrets.md) and the [workload gate](../README.md).

This slice uses the independently published `payment-service` image and owns PostgreSQL database `matchmate_payment`. Argo CD registration follows the reviewed rollout.

PayHere initiation, verified callbacks, reconciliation, and Booking facts. Keep provider secrets private; require public HTTPS callback controls and sandbox evidence before enabling online events.

Before registration, satisfy the shared [workload gate](../README.md), verify the [service README](../../../../../services/payment-service/README.md), and record rollout and rollback in a focused PR. Do not put secrets or credentials in this directory.
The slice defines the private API, separate migration Job, and `payment-outbox`, `payment-reconciliation`. See the [slice runbook](../../../../../docs/runbooks/staging-workload-rollout.md).
