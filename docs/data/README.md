# MatchMate Data Architecture

Account migration 3 adds a unique private `username` and makes `normalized_email` nullable. Existing accounts receive stable `user_<uuid>` usernames; the oldest administrator receives `admin`. New username registrations store no email and use `verification_state=NOT_REQUIRED`, which is never proof of verified email or identity. Account deletion clears email and pseudonymizes username. The down migration refuses to run after email-free accounts exist; use forward recovery.

## Staging physical topology

Staging uses one private Single-AZ RDS PostgreSQL instance with seven separate logical service databases and application/migration roles; see [ADR-0015](../adr/0015-staging-single-az-postgres.md). It has no zone failover, does not isolate service performance, and cannot restore a single service through instance point-in-time recovery. Versioned migrations are applied and verified on all seven databases. An encrypted snapshot restore into a private instance in the second zone reproduced all seven schemas and application permissions. Workload-scoped secret access remains a deployment gate. Do not use the RDS master account as an application identity.

Booking migration 6 adds venue collection and check-in timestamps, staff IDs, collection method, and a separate staff-command idempotency table. The immutable booking amount/currency remains the collection amount. Do not drop these columns during rollback after real collection; preserve financial and attendance history. See ADR-0006.

Account migration 2 adds `password_reset_token` (hashed one-use token, 30-minute expiry), `security_rate_window` (hashed bucket and atomic minute count), and `admin_totp` (AES-GCM encrypted secret, confirmation and last-used step). Password reset changes credential, increments token version, and revokes refresh sessions in one Account transaction. Member deletion pseudonymizes Account email and removes Account-owned profile/preference/credential/token rows; Account ID, minimal audit/consent/booking references remain until the cross-service retention policy is approved. See ADR-0003.

Event migration 3 adds `event.image_version` and an Event-owned `event_image` table (`event_id`, content type, up to 1 MiB JPEG bytes, update time). The Event database backup now includes uploaded media. Draft replacement increments the image version; no image bytes appear in the Event outbox. Existing rows default to version zero. Dropping the table during rollback would destroy uploads and is not an approved recovery step.

Event migration 2 adds `payment_options` (`ONLINE` default for existing rows). Booking migration 3 adds `payment_method` (`ONLINE` default). Event policy is draft-only under the current API; Booking method and price/currency are immutable snapshots. `AT_VENUE` creation increments `confirmed_count` rather than `held_count` atomically, while `ONLINE` retains the hold/expiry/payment-confirmation path. `CONFIRMED` for venue is a seat state; migration 6 separately records collection and check-in. Do not infer payment from the Booking state alone.

This guide defines service data ownership, proposed schemas, constraints, consistency, migrations, retention, and recovery. Table names are proposed until service migrations are accepted; ownership and invariants are architecture decisions.

## 1. Non-negotiable ownership rules

- Each service owns one logical PostgreSQL database, database user, migrations, backups, and restore procedure.
- No service reads or writes another service's tables, schema, replica, or migration history.
- Cross-service references are scalar IDs and are not database foreign keys.
- Cross-service joins belong in explicit read projections, APIs, or offline analytics—not application SQL.
- A data copy must have a defined source, purpose, refresh mechanism, staleness expectation, retention, and deletion behavior.
- Service events contain minimum safe facts, not database rows.
- Money uses fixed-precision decimals and explicit currency.
- Timestamps use UTC; business venue time zone is stored explicitly where required.
- Historical decisions use immutable snapshots and version references.

## 2. Database ownership map

| Owner | Core data | Authoritative invariants |
|---|---|---|
| Account/Profile | Accounts, credentials, roles, sessions, verification, profile, preferences, visibility, interests, blocks | Email uniqueness, credential/session security, source profile/preferences, account/block status |
| Event | Event, location, schedule, price, configured capacity/policy, organizer, lifecycle | Event state, configured limits, price definition, registration window |
| Booking | Booking, hold, allocation, price/policy snapshot, attendance, inbox/outbox | No oversell, one active booking, hold expiry, confirmed participation |
| Payment | Payment, provider callback, reconciliation, audit, inbox/outbox | Trusted amount/currency, callback uniqueness, payment state |
| Matchmaking | Ruleset, snapshots, candidates, scores, runs, suggestions, overrides, locked pairs, responses, consent, feedback | Eligibility/scoring reproducibility, unique pairing/response, immutable run history |
| Notification | Template, delivery, attempt, suppression/channel preference | Delivery idempotency, retry history, suppression |
| Moderation | Report, case, evidence reference, action, appeal, safety audit | Enforcement state, restricted evidence/audit, appeal history |

## 3. Account/Profile database

Suggested tables:

| Table | Important fields/constraints |
|---|---|
| `account` | `account_id`, normalized unique email, status, verification state, created/updated/deactivated times, version |
| `credential` | account ID unique, password hash parameters, changed time; never store plaintext |
| `role_assignment` | account, role, scope, grant/revoke audit |
| `refresh_session` | token-family ID, hash, issued/expiry/revoked/reuse times, device metadata minimized |
| `profile` | account unique, nickname, DOB private, derived/public age policy, broad location, bio, moderation/visibility state, version |
| `profile_interest` | profile, controlled interest taxonomy ID, importance where approved |
| `matching_preference` | accepted partner policy, age range, intention, location/language preferences, version |
| `questionnaire_answer` | account, question/version, approved typed answer, privacy class |
| `profile_media` | private object key, moderation state, ordering, content metadata; no public bucket URL |
| `block` | blocker, blocked, created/revoked time; unique active pair direction |
| `outbox` | event envelope and publication state |

Constraints and privacy:

- Normalize email before uniqueness comparison.
- Store date of birth privately; derive age-at-event, never expose DOB.
- Maintain an explicit public/community DTO allow-list.
- Treat preference/questionnaire answers as private by default.
- Block queries must support either-direction exclusion efficiently.
- Deactivation revokes sessions transactionally and starts retention-aware cleanup.

## 4. Event database

Event migration 6 adds `publication_review_version`, `publication_reviewed_by`, and `publication_reviewed_at` with an all-or-none constraint. They record the current event's publication approval without storing rights documents, venue contacts, or checklist evidence. Existing published rows remain null and require controlled review before production promotion. Do not remove populated review fields during rollback; forward-fix publication behavior and preserve evidence.

The Event service owns `event`, `event_image`, and transactional `outbox` tables. Migration 5 drops the former `event_audit` table and permanently removes any records it contained; new databases do not create it. Separate location and policy-history tables remain planned; until they are introduced, broad/exact location fields and policy version references live on the aggregate. Booking still owns all consumed-capacity data.

Suggested tables:

| Table | Important fields/constraints |
|---|---|
| `event` | ID, organizer ID scalar, name/description, status, venue time zone, start/end, registration open/close, price decimal, currency, version |
| `event_location` | event ID unique, approved venue fields, broad public location, optional PostGIS geography |
| `event_capacity_policy` | event, total/group limits, policy version, effective time |
| `event_matching_policy` | event, matching ruleset reference, round/group configuration, version |
| `outbox` | lifecycle and policy events |

Constraints:

- End must be after start; registration close before event start.
- Published event fields change only under explicit lifecycle rules.
- Price/currency changes create new versions and do not mutate Booking snapshots.
- Event cannot hard-delete when downstream business history exists; cancel/archive instead.

## 5. Booking database

Booking migration 1 implements `booking`, `capacity_allocation`, `idempotency_record`, `inbox`, and `outbox`. Migration 2 adds the cancellation timestamp used by idempotent unpaid-hold cancellation. Migration 6 records venue collection and check-in on `booking` and creates `booking_staff_action` for staff-command idempotency. A partial unique index prevents more than one active account/event booking, and a conditional allocation update prevents held plus confirmed capacity from exceeding the immutable configured limit. Separate attendance/no-show tables remain proposed.

Implemented tables and proposed extensions:

| Table | Important fields/constraints |
|---|---|
| `booking` (implemented) | ID, account/event scalar IDs, state, policy version, amount/currency snapshot, lifecycle times, venue collection method/actor/time, check-in actor/time, version |
| `booking_staff_action` (implemented) | actor, operation, idempotency key, booking, request fingerprint, time |
| `seat_hold` (proposed) | booking unique, event, allocation category, expiry, released time |
| `capacity_allocation` | event/category unique, configured policy version, held count, confirmed count, version |
| `attendance` (proposed) | booking unique, no-show policy and additional attendance history |
| `inbox` | unique event ID per consumer/handler |
| `outbox` | booking facts |

Constraints:

- Unique active booking for account/event.
- Atomic conditional update or short row lock protects allocation.
- Held + confirmed cannot exceed approved capacity for the versioned policy.
- Price/currency and relevant policy are immutable after hold creation.
- Expiry/release is idempotent.
- Confirmation requires allowed state and verified payment fact/approved override.

## 6. Payment database

Migration 1 implements `payment`, `provider_callback`, `payment_audit`, `idempotency_record`, `reconciliation_item`, `inbox`, and `outbox`. The current no-automatic-refunds policy has no refund table or command. Verified callback mismatches and conflicting results create open reconciliation items in the same transaction as state/audit/outbox changes; old pending-result items close when a final result arrives. The current migration is additive with no backfill; production rollback retains the isolated Payment database for financial evidence and uses forward recovery.

Suggested tables:

| Table | Important fields/constraints |
|---|---|
| `payment` | ID, booking unique active relation, order ID unique, amount/currency, state, provider, created/updated/completed time, version |
| `provider_callback` | provider event/payment ID or fingerprint unique, order, received time, verification result, sanitized metadata hash/reference |
| `refund` | Not implemented under the current no-refunds policy; any exception workflow needs a separate decision and migration. |
| `reconciliation_item` | payment/order, discrepancy type, status, owner, notes/audit, resolution |
| `payment_audit` | append-only state transition and verification decision metadata |
| `inbox` / `outbox` | idempotent integration |

Constraints:

- Store exact server-derived amount/currency before provider initiation.
- Callback uniqueness is persisted before state transition.
- Valid duplicate callbacks do not republish completion.
- Preserve immutable callback/audit evidence according to approved retention.
- Do not store card data or provider credentials.
- No refund ledger or endpoint exists under the current policy; provider disputes still require preserved evidence and manual review.

## 7. Matchmaking database

See [`../matchmaking/README.md`](../matchmaking/README.md) for algorithm behavior.

| Table | Important fields/constraints |
|---|---|
| `ruleset` | immutable version, status, weights, matrices, thresholds, missing-data/optimizer policy, approval metadata |
| `participant_snapshot` | run, participant, approved inputs, source versions, privacy classification, snapshot time; unique per run/participant |
| `matching_run` | event, run version unique, status, ruleset/algorithm version, creator, superseded link, timestamps |
| `candidate` | canonical pair key, eligibility, internal reason codes; unique per run/pair |
| `compatibility_score` | candidate unique, total, components/directions, safe reasons |
| `pairing_suggestion` | run, pair, adjusted weight, optimizer output order |
| `pairing_override` | run, original/replacement, actor, reason, before/after effect, time |
| `locked_pairing` | run/event/round, canonical pair, locked time; participant uniqueness enforced |
| `match_response` | pairing, account, question/policy version, response, time; unique active response |
| `reveal_consent` | pairing, account, policy version, decision/revocation, time |
| `reveal_consent_history` | pairing, account, increasing decision version, grant/revoke decision, policy version, idempotency key, time; append-only |
| `match_feedback` | pairing/account, structured ratings/flags, restricted free-text reference where approved |
| `inbox` / `outbox` | idempotent integration |

Rulesets and used snapshots are append-only. Never update history to make a new algorithm appear to have produced an old result.

The implemented prototype adds `event_scope` and `participant_projection` as Matchmaking-owned read models plus `pairing_selection`, `locked_participant`, `audit_log`, and transactional `outbox`. Development seed writes fixture projections only; production writers will be inbox-deduplicated consumers of minimum-safe facts. No Matchmaking query joins another service database.

## 8. Notification database

Migration 1 implements `notification_template`, `notification_delivery`, `notification_delivery_attempt`, `notification_preference`, `notification_suppression`, and `notification_inbox`. Migration 2 adds the member-owned `notification_feed_item` read projection and backfills existing non-suppressed deliveries. Migration 3 installs SMTP template variants. Migration 4 adds nullable `event_id` to delivery and a suppressed-attempt outcome so current event exclusion can stop pending sends and hide event-scoped feed items. Legacy booking deliveries without an event ID are conservatively suppressed when safety checking is enabled. Migration 5 adds immutable, delivery-ID-scoped `notification_delivery_replay` records for owner-command recovery of terminal failures. Replay keeps the existing business delivery/provider identity and only adds a bounded future-attempt budget. The slice stores recipient account IDs and minimum source identifiers only; it does not replicate contact destinations, profiles, payment details, or safety evidence.

| Table | Important fields/constraints |
|---|---|
| `template` | name, locale, channel, version, status, approved variables/content |
| `delivery` | business idempotency key unique, recipient account/channel, template version, state, scheduled time |
| `delivery_attempt` | delivery, attempt number, provider reference/status, sanitized error, timing |
| `notification_preference` | account/channel/category, allowed/suppressed, source/time |
| `notification_delivery_replay` | delivery, operator, reason, previous terminal state/attempts, bounded replay budget, timestamp; no destination/body/provider response |
| `suppression` | destination hash/account, reason, expiry/indefinite, audit |
| `notification_feed_item` | delivery unique, recipient account, read time, creation time; no copied message body or provider diagnostics |
| `inbox` / `outbox` | `notification_inbox` implements event consumption; a Notification outbox is deferred until safe delivery facts have an approved consumer |

Delivery state is `PENDING`, `PROCESSING`, `RETRY_SCHEDULED`, `DELIVERED`, `SUPPRESSED`, `PERMANENTLY_FAILED`, or `DEAD_LETTERED`. In-app `read_at` is independent of provider delivery state. A unique business key prevents repeated event/template/recipient delivery, one feed row references one immutable delivery/template snapshot, worker leases recover abandoned processing, and every completed provider attempt is append-only. Member feed queries and updates always constrain both item and authenticated recipient account. Do not replicate full profiles or payment payloads. Resolve only approved recipient/channel data through a constrained mechanism and retention policy.

## 9. Moderation database

Moderation migration 1 implements the first independently deployed schema. Reports store restricted descriptions and reporter IDs; owner history intentionally selects neither. Evidence is reference/integrity/retention metadata only. Actions and audit decisions are append-only; expiry and reversal change only effective state while preserving the original action. The service never joins another service database.

| Table | Important fields/constraints |
|---|---|
| `report` | reporter, target type/ID, category, description/reference, event, state, created time |
| `moderation_case` | case ID, risk/severity, owner, state, SLA times, restricted notes |
| `evidence_reference` | case, private object/reference, type, integrity metadata, retention/legal-hold state |
| `moderation_action` | case, target, action, scope, reason, effective/expiry time, actor; append-only |
| `appeal` | action/case, appellant, state, decision actor/reason/time |
| `moderation_audit` | append-only privileged views and changes |
| `outbox` | safe restriction/action facts only |

Implemented table names are `report`, `moderation_case`, `evidence_reference`, `moderation_action`, `appeal`, `moderation_audit`, and `outbox`. Assignment moves an open case to triage; an audited command moves triage to investigation, then either an action or audited dismissal resolves it. A partial unique index prevents simultaneous equivalent active actions. Production retention, legal hold, evidence-object storage, and deletion/anonymization remain **OPEN QUESTION — Safety/Privacy owner**.

Reporter identity and evidence are more restricted than general organizer data.

## 10. Transaction and integration patterns

### Local ACID

Use one database transaction for an aggregate state change plus its outbox record.

### Optimistic concurrency

Use version columns for Event, Booking, Payment, matching run review, and other concurrently edited aggregates. Reject stale updates with a stable conflict error.

### Capacity allocation

Use an atomic conditional update or short pessimistic lock on one event/category allocation row. Never count bookings and then insert without a lock/constraint.

### Outbox

- Insert event record with business state.
- Relay unpublished records to RabbitMQ.
- Mark published only after broker confirmation.
- Alert on outbox age and relay failure.
- Make relay crash/restart safe.

### Inbox

- Unique key on consumer + event ID.
- Insert inbox and apply business change in one transaction.
- A duplicate is acknowledged without applying the change again.
- Business operation also enforces idempotent state transitions.

### Read projections

Projections may combine safe facts across services for event discovery/admin dashboards. They are explicitly non-authoritative. Critical commands revalidate with the owner.

## 11. Indexing guidance

Indexes follow measured queries, but baseline candidates include:

- Account: normalized email unique, status/verification, profile visibility, blocks both directions.
- Event: status + registration/start time, organizer, type, searchable fields, PostGIS geography if used.
- Booking: account/event active unique, event/state, hold expiry, allocation event/category.
- Payment: order unique, provider ID/fingerprint unique, booking, state/update time, reconciliation status.
- Matchmaking: event/run version unique, run/status, canonical pair unique, participant locked lookup, response pairing/account.
- Notification: state/scheduled time, business idempotency key, provider reference, recipient/created feed pagination, and recipient unread partial index.
- Moderation: target/state, severity/SLA, assigned owner, action target/effective state.

Avoid indexing sensitive plaintext merely for convenience; evaluate encryption/search implications.

## 12. Migration policy

Every migration must include:

- Owning service and schema version.
- Purpose and affected behavior.
- Forward steps and expected lock/runtime impact.
- Backfill strategy and resumability.
- Validation queries/metrics.
- Compatibility window for old/new application versions.
- Rollback or forward-recovery plan.
- Backup/PITR impact.
- Retention/deletion effect.

For breaking changes use expand/migrate/contract:

1. Add backward-compatible schema.
2. Deploy writers/readers that support both forms.
3. Backfill and reconcile.
4. Switch authoritative reads/writes.
5. Observe and verify.
6. Remove old fields in a later deployment.

Never drop or repurpose data while a deployed version may still depend on it.

## 13. Seed and test data

- Production data is never copied into local/test environments without approved anonymization.
- Seed data contains fictional identities and no real contact/payment/safety evidence.
- Deterministic matching fixtures are versioned and expected outputs documented.
- Tests create isolated records and clean up through disposable databases/containers rather than deleting shared environments.

## 14. Retention, deletion, and audit

Exact periods require legal/product approval. Each table/event/object must be classified as operational, financial, safety, audit, analytics, or transient.

Account deletion flow:

1. Disable account and revoke sessions.
2. Publish `AccountDeactivated` with minimum identifiers.
3. Stop discovery, new booking, matching, reveal, and notifications as required.
4. Delete/anonymize service-owned data according to purpose and retention.
5. Preserve legally required financial/safety/audit records with access restrictions.
6. Track erasure through projections, object storage, analytics, and event-retention policy.
7. Document backup expiry and restoration re-deletion process.

Audit logs are tamper-resistant and access-controlled, but not an excuse to retain unlimited PII.

## 15. Backup and recovery

- Independent encrypted backups and PITR per service database.
- Backup/restore credentials separated from application credentials.
- Document dependencies and restoration order without creating cross-database transactions.
- Quarterly restore drills verify data, constraints, migrations, outbox/inbox, and application readiness.
- Reconcile booking/payment state and rebuild disposable projections after recovery.
- Planning target: RPO no more than 5 minutes, RTO no more than 30 minutes, pending approval and evidence.

## 16. Data-change checklist

Before merging a data change, verify:

- [ ] One service clearly owns it.
- [ ] No cross-service database access is introduced.
- [ ] Migration works from empty and latest production-like schema.
- [ ] Compatibility/backfill/validation/rollback are documented.
- [ ] Constraints enforce critical invariants.
- [ ] Index and query plans are appropriate.
- [ ] PII classification, encryption, logs/events, retention, and deletion are addressed.
- [ ] Component, concurrency, and recovery tests are updated.
- [ ] Service README, this guide, contracts, and change log are updated.
