# Staging MatchMate workload sources

The seven Go services and GraphQL gateway have independent workload sources. Each directory defines an API Service, Deployment, namespace, configuration and network policies. Database owners include a separate migration identity and CSI credential. Background binaries have independent Deployments. Six selected slices are now registered and healthy in the Spot rebuild. Payment and SMTP-dependent Notification remain inactive. The unified frontend is published by cloud Jenkins to private S3/CloudFront; the existing Vercel integration is a separate preview path.

Follow the [current rebuild runbook](../../../../docs/runbooks/spot-rebuild.md) for live status and remaining gates. Historic runtime/slice guides describe earlier deployment phases. Future inactive slices still require provider setup and reviewed first syncs.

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
