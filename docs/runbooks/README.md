# MatchMate Operational Runbooks

[Shut down and rebuild disposable staging](disposable-staging.md) only when every database record and manual RDS snapshot may be discarded.

The current AWS recovery and non-HA Spot rollout is tracked in [spot-rebuild.md](spot-rebuild.md). Earlier deployment records describe the retired environment.

Account security setup, administrator TOTP provisioning, and JWT rotation are covered by [account-security.md](account-security.md).

Every production service and critical cross-service workflow must have a runnable procedure that an operator unfamiliar with its implementation can follow safely.

Implemented initial runbooks:

- [`event-outbox-relay.md`](event-outbox-relay.md) — diagnose and recover Event lifecycle-fact publication without deleting or rewriting outbox data.
- [`event-publication-safety.md`](event-publication-safety.md) — approve image rights/content and verify event safety before publishing; respond to unsafe conditions and cancellation.
- [`notification-local.md`](notification-local.md) — Notification start/smoke checks, verified SMTP sender preflight, recipient preferences, targeted terminal-delivery replay, and privacy-safe diagnosis.
- [`moderation-local.md`](moderation-local.md) — start and diagnose the restricted Moderation API, expiry worker, database, and enforcement outbox without exposing report/evidence content.
- [`jenkins-ecr-publishing.md`](jenkins-ecr-publishing.md) — configure the trusted main Jenkins job, publish immutable staging images, verify ECR, and recover from a partial push.
- [`jenkins-ec2-controller.md`](jenkins-ec2-controller.md) — operate the deployed staging EC2 controller, connect privately through SSM, and review encrypted backup and application restore evidence.
- [`jenkins-ec2-agent.md`](jenkins-ec2-agent.md) — review the default-off staging build agent, Free Plan costs, private connection, and opt-in Terraform plan.
- [`jenkins-single-host.md`](jenkins-single-host.md) — current staging Jenkins controller and local agent topology, SSM access, validation, backups, and rollback. The older controller/agent runbooks retain historical setup and recovery evidence.
- [`eks-staging.md`](eks-staging.md) — operate the deployed EKS staging foundation, check cost and health, investigate drift, and retire it without removing Jenkins, ECR, or the state bucket.
- [`staging-workload-secrets.md`](staging-workload-secrets.md) — verify scoped Pod Identities, CSI-mounted database credentials, and certificate-verified RDS connections.

## Required runbooks

- Service health/degraded/unavailable response.
- Deployment, smoke verification, progressive rollout, and rollback/forward recovery.
- PostgreSQL failover, backup, point-in-time restore, and quarterly restore drill.
- RabbitMQ outage, queue lag, retry/DLQ inspection, controlled replay, and poison-message handling.
- Staging RabbitMQ bootstrap, PVC health, private access, restart, and snapshot recovery: [rabbitmq-staging.md](rabbitmq-staging.md).
- Outbox relay stall and inbox/consumer failure.
- PayHere callback failure, pending/mismatch/late payment, reconciliation, and refund.
- Booking capacity conflict and event cancellation.
- Matching-run failure, invalidation, rerun, lock conflict, and safety exclusion after lock.
- Notification provider outage and suppression/delivery investigation.
- Account compromise, PII exposure, secret rotation, moderation emergency, and event safety incident.

## Runbook template

Each runbook must include:

```text
Title and owner
Purpose and symptoms/alerts
Severity and business/user impact
Required access and safety warnings
Dashboards/log queries/metrics (without sensitive data)
Diagnosis decision tree
Step-by-step mitigation
Verification of business invariants
Communication/escalation contacts
Rollback or forward-recovery
Data reconciliation queries/procedures
Evidence to preserve and privacy restrictions
When to stop and escalate
Post-incident tasks and documentation/change updates
Last tested date and next review date
```

Never instruct an operator to directly edit another service's database or delete queues/data broadly. Use owner-service commands and verified, scoped recovery procedures. Material manual actions require audit and a second reviewer where risk justifies it.
