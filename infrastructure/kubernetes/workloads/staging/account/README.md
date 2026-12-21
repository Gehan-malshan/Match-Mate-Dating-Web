# Account/Profile staging deployment source

This source is registered and healthy in the current Spot staging rebuild. It includes the namespace, separate application/migration identities, owner-scoped CSI secrets, API and existing worker binaries. Follow the [current rebuild runbook](../../../../../docs/runbooks/spot-rebuild.md) for verified release status and remaining provider/MFA gates. Earlier Phase 07 preparation records are historical.

This slice uses the independently published `account-service` image and owns PostgreSQL database `matchmate_account`. Argo CD registration follows the reviewed rollout.

The API Deployment pins Account image `sha-42bf378ea008-ec2-b8` by immutable digest for username-only password-confirmed deletion. Its ECR Basic scan completed with no reported findings. The outbox worker stays on its prior digest because its event publication behavior did not change. To roll back, restore the prior API digest and sync this child Application; migration 3 remains expanded and rollback of schema 3 is unsafe once email-free accounts exist.

`ALLOWED_ORIGINS` includes the exact staged CloudFront and Vercel Production web origins. Account checks it for refresh, logout, and password-confirmed deletion after the GraphQL gateway forwards the browser `Origin` header. Keep this value aligned with `GRAPHQL_ALLOWED_ORIGINS` in the gateway runtime ConfigMap; an absent origin returns `ORIGIN_NOT_ALLOWED` for these security operations. Preview deployment origins are excluded. The pod template `config-revision` changes with the ConfigMap so Argo replaces the Account API pod. Roll back both ConfigMap and template revision together and sync this child Application; removing an active origin disables those operations on that host.

Identity, sessions, verified profiles, and private preferences. Plan secure JWT keys, Notification security-mail route, and authoritative Moderation checks before runtime rollout.

Before registration, satisfy the shared [workload gate](../README.md), verify the [service README](../../../../../services/account-service/README.md), and record rollout and rollback in a focused PR. Do not put secrets or credentials in this directory.
The slice defines the private API, separate migration Job, and `account-outbox`. See the [slice runbook](../../../../../docs/runbooks/staging-workload-rollout.md).
