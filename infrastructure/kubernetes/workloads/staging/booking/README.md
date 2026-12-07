# Booking staging deployment source

Phase 07 prepares `identity.yaml` with the namespace, separate application/migration ServiceAccounts, and scoped CSI SecretProviderClasses. This source is not yet registered with Argo CD and does not deploy the API. See [ADR-0018](../../../../../docs/adr/0018-staging-workload-secrets.md) and the [workload gate](../README.md).

Reserved for the independently deployed `booking-service` image. Database owner: `matchmate_booking`. Identity manifests exist, but no API Deployment or Argo CD Application is registered here yet.

Seat capacity, venue collection, and check-in. Plan Event policy reads, Account and Moderation checks, Payment completion consumption, idempotency, and last-seat concurrency evidence.

Before registration, satisfy the shared [workload gate](../README.md), verify the [service README](../../../../../services/booking-service/README.md), and record rollout and rollback in a focused PR. Do not put secrets or credentials in this directory.
