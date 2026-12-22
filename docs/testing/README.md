# MatchMate Testing and Quality Strategy

## Disposable staging checks

Run `pwsh -NoProfile -File infrastructure/scripts/lifecycle/Test-Lifecycle.ps1` on Windows to test plan restrictions, encrypted state, conflict refusal and retries without AWS. Run the staging Terraform tests with the mock provider. Run `go -C infrastructure/db-bootstrap test ./...` with `PRACTICE_TEST_PORT` pointing to a disposable local PostgreSQL 17 cluster on loopback, user postgres, trusted local connection. The integration test runs owner migrations in rolled-back schemas and verifies two initializations, credential absence, event eligibility and capacity totals.

Run `bun run test:web`, `bun run build:web` and `bunx playwright test tests/e2e/browser/parked-preview.spec.ts` to check the static preview. Playwright intercepts both deployment origins and simulates an unavailable API. Verify that the original public pages still work, that only the credential-free event probe reaches GraphQL and that account and reservation actions stay disabled. These tests do not prove a live teardown or recovery. Only run the [destructive exercise](../runbooks/disposable-staging.md) with the owner's explicit authorization.

ADR-0021 adds tests for username normalization/reserved names, password hashing, no verification token/email in the new signup, a private pending profile, username login, legacy email login, private `admin` sign-in without TOTP, and refusal of public admin registration. The migration/bootstrap component tests require a disposable PostgreSQL database. The browser event E2E now uses the username field. Before enabling staged signup, perform a live new-member signup/login and existing admin login with the gate still closed through a private path; then verify the public flow after gateway/frontend flags change. Email recovery for username-only accounts is intentionally unavailable.

Staging capability gates now have GraphQL tests for closed registration, email-link requests, online booking/checkout, and online event configuration, including the still-allowed venue event path. Frontend tests verify that disabled signup and checkout actions explain their status without creating an online hold, while venue reservation remains available. Run `bun run test:web`, `bun run typecheck:web`, `bun run build:web`, and `go -C services/graphql-gateway test ./graph ./internal/config`. A staging build also needs all three `VITE_*_ENABLED=false` values to match the gateway deployment flags; browser and live rollout checks remain necessary after publishing.

The monitoring source includes reviewed Helm inputs. Source tests require the approved dependency with a concrete version, an existing Grafana admin Secret and private monitoring Services. Secret manifests still fail policy when placed in a Helm input filename. Helm dependency build/lint/template and a live Argo sync supplement these source tests.

The non-HA Spot rebuild adds credential-free Terraform mock-provider plans for single NAT routing, Spot worker count and zone placement, and CNI prefix delegation. The staging infrastructure workflow runs terraform test after validation. Kubernetes source tests preserve ClusterIP for owner APIs and require the gateway's private ALB NodePort 30080, Local traffic policy and restricted private-subnet ingress. Live rollout, node replacement and ALB target checks remain required.

The staging GitOps source policy validates each database `SecretProviderClass` against its owner namespace and app/migration identity, rejects secret sync into a Kubernetes Secret, and requires Pod Identity. Its unit tests include cross-service credential denial. Run `go -C infrastructure/kubernetes/validation test ./...` and `go -C infrastructure/kubernetes/validation run . ..`; live mount and RDS TLS tests remain required after deployment.

The same GitHub check tests, vets, and builds the static Linux workload launcher before a Phase 07 source change can merge.

GitOps source preparation is checked by `.github/workflows/staging-gitops-source.yml` on every pull request and `main`: it parses Kubernetes YAML, rejects plaintext Secret manifests, wildcard project access, the default Argo CD project, unsafe Application sources/targets, automatic pruning, and mutable ECR image tags. The check uses no AWS or cluster credentials. Before registering a new child Application, also run EKS server dry-run, review the AppProject/destination and dependency gates, and verify Argo CD sync/health plus workload smoke tests after merge. See [Kubernetes source guide](../../infrastructure/kubernetes/README.md).

Staging database infrastructure pull requests run `.github/workflows/staging-database-infrastructure.yml`: Terraform formatting/validation without AWS credentials, plus Go bootstrap compile/test/vet. This CI check does not apply Terraform, reach RDS, or replace the controlled staging migration and restore verification in `docs/runbooks/rds-staging.md`.

The Event browser E2E uses `127.0.0.1` for both the Vite origin and GraphQL endpoint. Keep their hosts aligned so the local `SameSite=Lax` refresh cookie can restore the administrator session after route navigation. Inside Docker Compose, the Event Service obtains Account JWKS through `account-api`, not a Docker Desktop host alias; otherwise Linux CI rejects valid administrator tokens. Run `docker compose up --build -d` followed by `bun run test:e2e:event`; CI retains Playwright screenshots and traces for failed runs.

The publication journey also verifies that a member-facing catalogue card and the public JPEG media response exist only after administrator publication. The Event manager explains the draft/photo visibility transition after save; browser coverage must preserve that distinction.

The venue-only browser case now exercises a member signup/login, admin draft/publication/open registration, member seat reservation, and admin collection/check-in. It asserts that an uncollected venue booking cannot be checked in. Keep this case in the Event browser CI workflow when booking, gateway, or account behavior changes. A passing local case does not replace the controlled live staging journey or the Booking PostgreSQL contention suite.

Booking's PostgreSQL component suite must run with `BOOKING_TEST_DATABASE_URL` and migration 6. It covers last-seat contention, venue collection before check-in, idempotent retries, confirmed venue cancellation denial, online hold expiry, duplicate Payment facts, and capacity recovery. CI needs a real PostgreSQL service; unit tests alone do not prove allocation safety. Staff authorization and GraphQL/browser behavior require separate checks.

Moderation release checks include a suspended password login and refresh yielding only `appeal` role, a GraphQL login that does not fetch `/users/me`, owner-scoped action list and appeal submission through the gateway, denial of ordinary member/admin routes, and normal access after appeal reversal. PostgreSQL component coverage verifies action application, reversal, and expiry.

Administrator registration contract tests verify that Booking's `entryEligible` survives the GraphQL identity join and is displayed separately from confirmed booking state. Stale signed tokens from suspended administrators must be denied by Moderation, Booking, and Matchmaking service authorization.

Account security gates now include RFC 6238 TOTP/replay and encrypted-secret tests, JWT overlap tests, password-reset single-use and admin-Google-bypass unit tests, security-message endpoint authorization/template tests, plus a disposable-PostgreSQL suite for migration 2, concurrent rate windows, reset/session revocation, TOTP replay/session strength, and Account-owned deletion minimization. Set `ACCOUNT_TEST_DATABASE_URL` to a disposable migrated database to run the component suite. Before production, run SMTP acceptance/failure and bounce tests, cross-replica JWKS overlap tests, browser registration/recovery/MFA/deletion journeys, and cross-service deletion/privacy checks. These remaining checks are not implied by a passing unit suite.

Event Delete/Restore checks must prove administrator-only authorization, draft/cancelled-only deletion, stale-version conflicts, no hard deletion, active-versus-archived list separation, restoration, and preserved booking references. Browser E2E for the confirmation interaction remains a production gate. Event audit history is no longer stored.

Admin registration-feed checks cover role denial at Booking and GraphQL, bounded pagination, the global PostgreSQL ordering/index, the member identity join, and frontend build behavior. Browser E2E with real bookings remains required before production; pay-at-venue confirmation must never be labelled as collected payment.

Event image tests cover unauthorized upload, invalid/oversized/malformed image, metadata removal, draft-only writes, no public draft exposure, post-publication read, cache/version behavior, and gateway proxy bounds. The Playwright Event journey covers create, browser image upload, approval-gated publish, cancel, recoverable delete/restore, and event-scoped registrations. `.github/workflows/event-browser-e2e.yml` runs it for affected pull requests and `main`, retaining failure evidence for 14 days. Edge abuse-rate and backup-size evidence remain production infrastructure gates.

The event payment-choice slice adds unit coverage for allowed methods and server-derived venue confirmation, GraphQL/front-end build checks, and a disposable-schema Booking PostgreSQL component test for one-seat contention and idempotency (`BOOKING_TEST_DATABASE_URL`). Before production, add browser E2E for all three options, migration upgrades from prior schemas, broker redelivery, and PayHere sandbox evidence for online events. Venue confirmation must never be interpreted as payment collection.

This guide defines mandatory testing levels, ownership, critical scenarios, environments, and CI gates. Tests are part of the architecture: they prove privacy, money, capacity, matching, moderation, and compatibility invariants.

### Frontend workflow regression checks

Use a simulated clock for published admin events. **Open registration** must enable at the opening instant, disable at the closing instant and recheck after the tab resumes. Check independent schedules, the venue time zone, and windows longer than the browser timeout limit. Advancing time alone must never send a mutation.

Run `bun run test:web`, `bun run build:web` and the [event browser suite](../../tests/e2e/README.md). Check guest navigation at 320 CSS pixels with Tab, Enter and Escape. Check the selected event after password login, profile section retention, the photo retry after an interrupted upload, and staff payment and check-in controls. Review long names and unavailable listings. Confirm disabled online payment and email actions respect build flags.

Verify reduced motion, focus visibility, reading order, contrast, accessible names and safe mobile spacing on the rendered app. Automated accessibility checks complement manual screen-reader review and participant testing.

## 1. Principles

- Test behavior and invariants, not framework implementation details.
- Use deterministic tests with controlled time, IDs, randomness, and provider responses.
- Keep service unit/component tests with the service; keep cross-system tests under `/tests`.
- Use real PostgreSQL/RabbitMQ dependencies for behavior that depends on transactions, locks, SQL, migrations, redelivery, or acknowledgements.
- Mock external providers at the adapter boundary; also run approved sandbox/recorded-contract tests.
- Every defect receives a regression test at the lowest useful level.
- Flaky tests are failures to fix, not checks to rerun until green.
- Tests may not use real customer PII, credentials, payment data, or safety evidence.

## 2. Test levels

| Level | Purpose | Typical scope | Runs |
|---|---|---|---|
| Unit | Domain rules, values, scoring, state transitions | Pure Go/TypeScript, no network/database | Every change |
| Component | One service with real database/broker/adapters | Migrations, repositories, HTTP, outbox/inbox, locks | Every affected service PR |
| Contract | Producer/consumer and frontend/API compatibility | OpenAPI, AsyncAPI, generated clients, schema compatibility | Every contract/consumer change |
| Integration | Multiple real services/dependencies | Payment-to-booking, account restriction propagation | Relevant PR and main |
| End-to-end | Critical user journeys through public edge/UI | Register-to-event-to-match | Main, staging, release |
| Performance | Latency, throughput, contention, saturation | Discovery, last seat, callbacks, matching, queues | Scheduled/release and risk changes |
| Failure/recovery | Controlled dependency failure and restoration | Broker/DB/provider outage, redelivery, restore | Release and architecture changes |
| Security/privacy | Abuse, authorization, leakage, replay, secrets | API/UI/infrastructure and audit | Every sensitive change and release |

Moderation changes additionally require member/organizer/moderator/admin authorization tests, owner-report leakage checks, append-only action/appeal/audit tests, action expiry/reversal tests, duplicate report/event tests, and matching/reveal race evidence once downstream consumers exist.

## 3. Test ownership and location

```text
frontend/apps/web/                unified member/admin frontend unit/component tests
services/graphql-gateway/         GraphQL schema, resolver, auth, and proxy tests
services/<service>/              service unit/component tests
contracts/                        schemas and compatibility fixtures
tests/contract/                   cross-component contract checks
tests/e2e/                        critical complete journeys
tests/performance/                load/contention/soak plans and scenarios
```

Every test suite has an owner, execution command, dependencies, expected duration, and failure-triage guidance in its local README once code exists.

## 4. Unit test requirements by domain

### Account/Profile

- Email normalization/uniqueness.
- Password/session/token lifecycle and reuse detection.
- Profile visibility allow-list.
- Age-at-event calculation boundaries.
- Preference/questionnaire validation.
- Block/unblock and account-state rules.
- Contact-information/content validation.

### Event

- Date, registration, and lifecycle transitions.
- Price/currency validation.
- Administrator-only event creation, organizer ownership for later event operations, and event policy versions.
- Publication/cancellation constraints.

### Booking

The first executable slice has deterministic tests for Event registration validation and server-derived price/expiry behavior. Real PostgreSQL last-seat contention, migration, inbox/outbox, expiry crash/retry, and RabbitMQ failure tests remain required before release.

- State transitions and cancellation policy.
- Hold expiry and idempotent release.
- One active booking per account/event.
- Capacity category/policy rules.
- Immutable price snapshot.

### Payment

`PAYMENT_TEST_DATABASE_URL` enables a disposable-schema PostgreSQL component test for concurrent initiation, verified/invalid/duplicate callbacks, amount mismatch, contradictory provider result, outbox uniqueness, and review queue paging. Without it this test is skipped; a green default Go run alone is not production payment evidence. Live RabbitMQ failure/redelivery and PayHere sandbox checks remain required.

The first executable slice has deterministic unit coverage for snapshot money/state validation, PayHere request hashing, callback signature verification, tampering rejection, and provider status mapping. The Booking consumer is implemented, but real PostgreSQL migration/repository concurrency, HTTP/auth contract, broker outage/redelivery, sandbox E2E, and recovery evidence remain required before release.

- Request/hash adapter inputs.
- Exact decimal amount/currency verification.
- Callback signature and all mismatch outcomes.
- Idempotent state transitions, refund limits, reconciliation classification.

### Matchmaking

- Every hard filter and reason code.
- Component calculations, missing-data policy, weight normalization.
- Directional score combination.
- Optimizer fixtures, determinism, tie-breaking, unmatched reasons.
- Override/lock/response/reveal rules.

### Notification

The executable slice has deterministic coverage for event routing/schema validation, privacy-safe ignored payloads, template variable allow-lists, subject safety, bounded retry timing, production sender-verification configuration, health behavior, ES256 member authentication, owner-scoped feed/read/preference behavior, cursor/popup selection, frontend API behavior, and a disposable-schema PostgreSQL component harness for inbox/delivery/feed/suppression/attempt/replay behavior. Required RabbitMQ redelivery/DLQ, SMTP-provider sandbox evidence, crash-window/load evidence, bounce/complaint webhook tests, and production canary evidence remain deployment gates.

- Template variable validation and privacy policy.
- Business idempotency key.
- Suppression/preference and retry classification.
- Notification-feed ownership, concealed cross-account reads, pagination, unread/read idempotency, and no provider/private-data leakage.
- Popup polling must not replay old unread items on initial page load and must honor reduced motion.

### Moderation

- Case/action/appeal states.
- Effective/expiry behavior.
- Target restrictions and role/scope rules.
- Reporter/evidence visibility.

The executable Moderation suite covers report validation, malformed/oversized-shape JSON, per-subject rate limiting, role isolation, invalid JWT issuer/audience/expiry/algorithm/subject, invalid resource IDs, privileged-view auditing, strict `OPEN -> TRIAGED -> INVESTIGATING -> ACTIONED | DISMISSED` transitions, duplicate reports/actions, owner-only appeals, single appeal decisions, expiry idempotency, owner-history description suppression, minimum-safe outbox payloads, outbox claim/publish behavior, and append-only audit counts. The private endpoint requires a separate service token. PostgreSQL coverage now asserts effective applied, reversed, and expired states plus owner-safe action summaries; set `MODERATION_TEST_DATABASE_URL` for that disposable-schema test. Account tests cover restricted appeal role and reversal; Booking tests cover a concurrent admission decision, existing-booking entry eligibility, and reversal; Matchmaking tests cover exclusion, hidden profiles, reveal prevention, reversal, and outage denial; Notification tests cover send suppression and outage retry.

Still required before production are cross-service action/booking/lock/send race evidence under load, RabbitMQ outage/redelivery confirmation, gateway/distributed rate-limit tests, browser moderator/member appeals, and approved retention/legal-hold tests. A unit race test does not prove atomicity across service databases; see ADR-0005.

## 5. Component test requirements

Every Go service component suite must cover:

- Migrations from empty database.
- Migrations from the latest supported previous schema fixture.
- Repository constraints and query behavior.
- Transaction rollback.
- Optimistic/pessimistic concurrency where used.
- HTTP serialization, validation, authorization, errors, pagination, idempotency.
- Outbox creation and relay confirmation behavior.
- Inbox deduplication and repeated event delivery.
- Retryable versus permanent consumer/provider errors.
- Sanitized logging and expected metrics/audit records.

Use disposable dependency containers or isolated ephemeral databases. Do not share mutable databases between parallel tests.

## 6. Contract testing

### GraphQL and REST/OpenAPI

- Validate the GraphQL SDL and regenerate server bindings.
- Compile every frontend operation against the schema and test variable-only user input.
- Verify member/admin authorization at route, GraphQL resolver, and owning-service layers.
- Bound pagination, request size, query depth/complexity, aliases, and resolver fan-out.
- Detect breaking field/input/enum/nullability changes and keep an explicit migration window.

- Lint every specification.
- Validate requests/responses/errors against schemas.
- Compile generated TypeScript clients and any Go interfaces.
- Detect breaking removal, required-field, type, enum, status, and semantic changes.
- Verify authentication/authorization documentation and examples.
- Verify `application/problem+json`, pagination, time, money, and idempotency conventions.

### RabbitMQ/AsyncAPI

The staging Phase 6 broker passed a bound encrypted gp3 claim, private AMQP allow/deny ingress, persistent message retention across pod restarts, a requeue/redelivered probe, a disposable DLQ path, and an encrypted snapshot restored to an isolated broker. See [staging broker operations](../runbooks/rabbitmq-staging.md) for evidence and recovery limits. A real consumer crash/redelivery integration test remains necessary when the first application service is deployed. Do not use real member events in these drills.

- Validate event envelope and payload at producer and consumer boundaries.
- Detect incompatible required fields, type/enum changes, routing/version changes.
- Run producer fixtures against all known consumer schemas.
- Verify unknown additive fields are ignored.
- Verify unsupported major versions fail visibly and enter the defined recovery path.
- Verify duplicate, delayed, reordered, and replayed delivery where ordering is not guaranteed.

No database entity may be used as a contract fixture.

## 7. Mandatory end-to-end journeys

### Journey A — member onboarding

```text
Register -> verify -> login -> complete profile/preferences
-> profile approved -> safe community profile visible
```

Verify no private field is exposed.

### Journey B — event purchase

```text
Discover event -> create hold -> PayHere sandbox success
-> callback verification -> confirmed booking -> matching eligibility
```

### Journey C — payment failure and recovery

```text
Hold -> payment pending/timeout/failure/duplicate/late callback
-> correct final state -> reconciliation/refund where required
```

### Journey D — matching

```text
Confirmed cohort -> generate run -> inspect reasons -> override if needed
-> lock -> publish -> each member sees only own permitted information
```

### Journey E — post-event

```text
Attend -> structured response -> mutual/non-mutual outcome
-> consent-controlled reveal -> feedback/report
```

### Journey F — safety restriction

```text
Report/block/restrict member -> removed from discovery and unlocked matching
-> reveal prevented -> audit preserved -> authorized appeal/reversal
```

## 8. Concurrency and performance tests

Baseline scenarios:

- Hundreds of concurrent attempts for the final available seat; capacity never exceeded.
- Repeated booking/payment idempotency keys.
- PayHere callback burst including duplicates and reordered outcomes.
- RabbitMQ outage and backlog recovery without duplicate business effects.
- Event discovery at expected launch query load with representative filters/data.
- Matchmaking generation at expected event size and approved growth multiplier.
- Concurrent administrator review/lock attempts; one valid lock/version result.
- Notification provider slowdown without starving critical workers.

For each scenario record workload, data volume, duration, target, measured result, bottleneck, and environment. A performance test without a target is diagnostic, not a release gate.

## 9. Security and privacy tests

### Authentication/session

- Brute-force/rate-limit behavior.
- Invalid/expired/wrong-issuer/audience/signature tokens.
- Refresh rotation, reuse, revocation, deactivation.
- Email enumeration resistance.

### Authorization

- Every object endpoint tested as owner, unrelated member, scoped organizer, unrelated organizer, moderator, support, admin, and service account as applicable.
- Horizontal and vertical privilege escalation.
- State-dependent authorization after cancellation, restriction, or event completion.

### Privacy

- Community profile allow-list snapshot tests.
- No private fields in APIs, events, logs, traces, metrics labels, notifications, exports, or errors.
- Block symmetry and reporter identity protection.
- Exact location, DOB, preferences, moderation evidence, and payment metadata protection.

### Payment/security abuse

- Callback replay/tampering, wrong amount/currency/order/merchant.
- Request-size, malformed payload, signature comparison, rate limit.
- Provider timeout and forged client success.

### Application security

- SQL/command/template injection as applicable.
- XSS and unsafe rich content.
- SSRF in URL/media/provider adapters.
- File type/content mismatch, malware scanning, oversized/decompression abuse.
- CORS/CSRF/cookie configuration according to chosen token transport.
- Dependency, container, secret, and IaC scanning.

## 10. Failure and recovery tests

- PostgreSQL connection loss and failover.
- RabbitMQ unavailable during local commit and during consumption.
- Outbox relay crash before/after publish acknowledgement.
- Consumer crash before/after inbox/business commit.
- PayHere timeout/unavailable/malformed response.
- Notification provider outage and DLQ replay.
- Redis outage causes safe fallback, never incorrect authority.
- Backup restore to an isolated environment followed by migration and reconciliation.
- Deployment rollback with backward-compatible schema.

Recovery tests verify final business invariants, not merely process restart.

## 11. Test data strategy

- Use builders/factories with fictional, obvious test identities.
- Centralize controlled clocks and ID generation.
- Maintain versioned deterministic matching matrices and expected outputs.
- Maintain sanitized provider callback fixtures for every verification path.
- Generate large datasets deterministically for performance tests.
- Never use production exports unless explicitly approved and irreversibly anonymized.

## 12. CI workflow evolution

### Repository-only stage

- Markdown lint/link checks.
- Required folder/document validation.
- Secret and filename checks.

### Code stage

An always-running CI gate determines changed components and calls reusable workflows:

```text
PR -> repository/docs/contracts checks
   -> affected frontend lint/type/test/build
   -> affected Go format/vet/lint/unit/component
   -> migration and contract compatibility
   -> security/dependency scan
   -> aggregate required CI result
```

### Main/release stage

- The Windows Jenkinsfile runs frontend checks, eight Go service test suites, and the Event browser journey before its staging ECR publishing stage. A failed earlier stage prevents publishing; non-main branches skip publishing. The first tagged OCI index was unscannable; build #13 published eight single `linux/amd64` image manifests and all tagged ECR Basic scans completed with zero reported findings. Its archived manifest lists the eight image references. `Jenkinsfile.linux` runs equivalent validation on the local `matchmate-local-agent` node of the controller EC2. Build #8 passed 28 frontend tests, eight Go suites, and the Event Playwright journey; the browser stack starts the GraphQL gateway and its declared dependencies, then Compose cleanup in `post` removes containers and volumes. Jenkins listens on loopback 18088 to avoid the GraphQL port 8080 collision. The Linux pipeline contains no ECR stage. Keep the Windows publisher until a scoped Linux ECR stage and a fresh immutable tag are proven. See the [publishing runbook](../runbooks/jenkins-ecr-publishing.md) and [single-host runbook](../runbooks/jenkins-single-host.md).
- Future optimization: build only changed images once; the current Jenkins stage builds all eight for each trusted main run.
- Tag with immutable commit SHA.
- Scan, generate SBOM, sign/attest, and publish.
- Deploy same artifact to staging.
- Run smoke/critical E2E.
- Require protected production approval.
- Progressive production rollout, verify health, rollback on defined criteria.

## 13. Quality gates

A pull request cannot merge when:

- Required test suite fails or is skipped without approved reason.
- Contract compatibility fails.
- Migration validation fails.
- Critical/high unaccepted security findings exist.
- Privacy/authorization behavior is untested.
- Documentation and change record are missing for behavior changes.
- A flaky test is hidden by retry-only behavior.

Coverage percentages are secondary. Critical invariants require explicit tests even when aggregate coverage appears high.

## 14. Test completion checklist

- [ ] Acceptance criteria map to tests.
- [ ] Happy, boundary, invalid, unauthorized, duplicate, concurrent, and dependency-failure paths are considered.
- [ ] Migrations and contracts are tested.
- [ ] Logs/events/notifications are checked for sensitive data.
- [x] Gateway request-bound tests reject excessive selection depth and request payloads; gateway/owner role checks remain covered by GraphQL and service tests.
- [ ] Test data is fictional and isolated.
- [ ] Performance/security/recovery tests are included when risk requires them.
- [ ] CI commands and local reproduction are documented.
- [ ] Change log records verification evidence.
