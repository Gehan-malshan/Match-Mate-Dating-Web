# Moderation staging deployment source

Reserved for the independently deployed `moderation-service` image. Database owner: `matchmate_moderation`. No workload manifest or Argo CD Application is registered here yet.

Authoritative safety actions, appeals, and private effective-state reads. Plan strict service authentication, safety outage behavior, privacy-safe events, and audited operator access.

Before registration, satisfy the shared [workload gate](../README.md), verify the [service README](../../../../../services/moderation-service/README.md), and record rollout and rollback in a focused PR. Do not put secrets or credentials in this directory.
