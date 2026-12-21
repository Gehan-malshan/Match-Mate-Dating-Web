# Matchmaking staging deployment source

This source is registered and healthy in the current Spot staging rebuild. It includes the namespace, separate application/migration identities, owner-scoped CSI secrets, API and existing worker binaries. Follow the [current rebuild runbook](../../../../../docs/runbooks/spot-rebuild.md) for verified release status and remaining provider/MFA gates. Earlier Phase 07 preparation records are historical.

This slice uses the independently published `matchmaking-service` image and owns PostgreSQL database `matchmate_matchmaking`. Argo CD registration follows the reviewed rollout.

Deterministic matching from confirmed Booking and current Account/Moderation facts. Require rule-version approval, consent, safety exclusions, and performance evidence before running live cohorts.

Before registration, satisfy the shared [workload gate](../README.md), verify the [service README](../../../../../services/matchmaking-service/README.md), and record rollout and rollback in a focused PR. Do not put secrets or credentials in this directory.
The slice defines the private API, separate migration Job. See the [slice runbook](../../../../../docs/runbooks/staging-workload-rollout.md).
