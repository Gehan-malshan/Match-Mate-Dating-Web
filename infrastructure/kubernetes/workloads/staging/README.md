# Staging MatchMate workload sources

The seven Go services and GraphQL gateway have independent workload sources. Each directory defines a private API Service, Deployment, namespace, configuration and network policies. Database owners include a migration Job with its own ServiceAccount and CSI credential. Background binaries already shipped by service images have separate Deployments. The unified React frontend remains a separate Vercel build.

The sources are inactive until each owner is registered through a reviewed Argo CD child Application and passes the deployment gates. See the [runtime runbook](../../../../docs/runbooks/staging-runtime-configuration.md) and [slice rollout runbook](../../../../docs/runbooks/staging-workload-rollout.md).

| Directory | ECR repository | Data owner |
|---|---|---|
| `account/` | `account-service` | `matchmate_account` |
| `event/` | `event-service` | `matchmate_event` |
| `booking/` | `booking-service` | `matchmate_booking` |
| `payment/` | `payment-service` | `matchmate_payment` |
| `matchmaking/` | `matchmaking-service` | `matchmate_matchmaking` |
| `notification/` | `notification-service` | `matchmate_notification` |
| `moderation/` | `moderation-service` | `matchmate_moderation` |
| `graphql-gateway/` | `graphql-gateway` | None; BFF only |

Each application mount uses the owner app database and runtime classes. Migration Jobs mount only the owner migration class. Git stores digests and nonsecret configuration. AWS Secrets Manager stores secret values.

Promote one service at a time through `gehan` → reviewed PR → `main` → Argo CD sync → smoke test. Do not put unready child Application YAML in the active `argocd/apps/` folder. Follow the [Argo CD runbook](../../../../docs/runbooks/argocd-staging.md), [RDS runbook](../../../../docs/runbooks/rds-staging.md), and each [service README](../../../../services/README.md).
