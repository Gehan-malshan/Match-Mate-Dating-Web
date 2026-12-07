# Matchmaking staging deployment source

Reserved for the independently deployed `matchmaking-service` image. Database owner: `matchmate_matchmaking`. No workload manifest or Argo CD Application is registered here yet.

Deterministic matching from confirmed Booking and current Account/Moderation facts. Require rule-version approval, consent, safety exclusions, and performance evidence before running live cohorts.

Before registration, satisfy the shared [workload gate](../README.md), verify the [service README](../../../../../services/matchmaking-service/README.md), and record rollout and rollback in a focused PR. Do not put secrets or credentials in this directory.
