# Staging workload slices

**Current status:** EKS was retired on 2026-12-10. The checks below document the earlier deployment. Restore the cluster, Argo CD and retained broker storage before a new rollout. See the [EKS recovery procedure](eks-staging.md#retirement-procedure-only-when-approved).

Phase 07 Step 5 prepares the eight independent sources in `infrastructure/kubernetes/workloads/staging/`. Step 6 registers and syncs each child Application after its prerequisites are ready. Use the actual [runtime settings](staging-runtime-configuration.md), [database baseline](rds-staging.md) and [Argo CD access procedure](argocd-staging.md).

The first slice set pins EC2 Jenkins build #5 (`sha-85a89d3a1678-ec2-b5`). Both Jenkins artifacts contain nine references. All nine ECR Basic scans completed with zero reported OS findings. The corrected launcher digest is `sha256:af0f05dc49cb75c6507d0d2768a060ccc1421fe0241547ec682798ea0c2197d2`.

On 2026-12-08 the staging Kubernetes API accepted all 112 workload source objects through strict server dry runs. Namespaced requests were validated in temporary restricted namespaces and those namespaces were removed. This checks API admission and schema, while live mounts, migrations, network enforcement, and readiness still require a real rollout.

## Verify source

Run `go -C infrastructure/kubernetes/validation run . ..` and `go -C infrastructure/kubernetes/validation test ./...`. The tests check the service port and class ownership for each slice. Check the pinned digests against the EC2 Jenkins release artifact. Validate namespaced resources with `kubectl apply --dry-run=server -f <slice-directory>` once the target namespace exists. Server dry run cannot provision a namespace for the rest of the request.

The launcher uses the bootstrap credential's `dbname` key and verifies the RDS hostname and CA. Each owner application mounts its own `database/app` and runtime credential. Migration uses `database/migrate` alone. Account, Event, Matchmaking and Moderation migration programs call the shared service config loaders, so Jobs omit API production settings and invoke the migration binary directly. Jobs use a Sync hook after wave -2 prerequisites and before wave 0 application resources. Retain the last Job for inspection until the next sync. Do not select only individual API resources on the first sync.

Account, Event, Payment, Matchmaking, Notification and Moderation use database-backed HTTP readiness. Booking and the gateway use TCP readiness because the current binaries expose liveness only. Check their database or upstream operations during smoke testing. Workers have no health HTTP endpoints. Observe logs, restarts, queue consumers, outbox backlog and delivery progress. The initial single replica per process is for staging.

## Roll out in dependency order

On 2026-12-08, PRs #53 and #54 registered and manually synced Account, Moderation, Event, Booking and Matchmaking in that order. All five children were Synced and Healthy. All five migration Jobs completed, 12 Deployments had their one replica Ready, and 29 CSI mounts showed mounted. Each API has a private ClusterIP. There was no cluster ingress.

Account returned readiness HTTP 200 and JWKS key `account-staging-1`. Event returned its public event list through a private port-forward. Unauthenticated protected-route checks returned HTTP 401 in Moderation, Event, Booking and Matchmaking. Account, Moderation, Event and Booking broker connections were running, and `booking.payment.v1` showed one consumer. These checks verify rollout and basic service behavior. Member sign-in, venue reservation, real matching runs, live secret denial tests and provider journeys still need separate evidence.

Notification and Payment are still missing approved SMTP and PayHere Sandbox inputs respectively. Keep member registration closed until Notification delivery is verified. Register the gateway after its dependencies and browser origin are ready.

1. Account. Verify migration success, `/health/ready`, `/.well-known/jwks.json` and account outbox connectivity.
2. Moderation. Verify safety authorization against the Account signing key, then check its relay and expiry worker.
3. Event. Verify public reads privately, protected admin routes and the Event outbox relay.
4. Booking. Verify Event and Moderation calls, venue holds and Booking's expiry, relay and payment-event consumer. Do not enable checkout before the consumer has created its queue.
5. Notification. Supply the verified SMTP sender and settings. Add a reviewed egress policy for the approved SMTP endpoint from the processes that deliver mail, including the API for security mail. Verify SMTP and delivery. Complete this before opening member registration or starting workflows whose messages must reach the Notification queue. Verify the consumer binds that queue before generating those events.
6. Payment. Supply approved PayHere Sandbox credentials, HTTPS return and callback URLs, and reviewed callback ingress. Check checkout, callback, outbox and reconciliation. Venue bookings can be tested without this slice.
7. Matchmaking. Verify the gateway's cohort assembly with confirmed Booking, Account and Moderation facts and the service's deterministic engine. The current deployed image includes the API and migrator, without a separate matchmaking outbox executable. Track external matchmaking event delivery separately.
8. GraphQL gateway. Verify private routing and authorization. The source has no browser origin enabled by default. Set the approved frontend origin and add reviewed ingress rules before browser traffic. If adding optional Google OAuth, review Account egress to Google's OAuth endpoints and configure the registered callback.

In each child Application use the exact source repository and destination namespace, retain disabled pruning, and perform the first sync manually. Current app policies allow DNS, own database access over RDS TCP 5432, and named private service or broker connections where required. Provider egress and ingress are separate reviewed rules, because the external destinations are not yet approved. Confirm network-policy enforcement for the actual pod types and preserve the private RDS security group as a separate control.

## Smoke test and rollback

After sync, inspect the migration Job, wait for API and worker rollouts, and confirm the live image IDs match the reviewed digests. Port-forward the private ClusterIP or test from an authorized in-cluster client. Check both authentication and ownership on protected requests. Verify allowed and denied secret access without reading secret values. Stop if a migration, mount, readiness check, or required journey fails.

For rollback, revert the manifest change to the last verified digest and settings. If the first release has to be stopped, review and commit a scale-down. Removing a manifest alone can leave live resources with pruning disabled. Keep migration rollback or forward repair separate and confirm schema compatibility before reverting an application image.
