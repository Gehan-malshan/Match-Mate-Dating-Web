# Staging MatchMate workload sources

The runtime slice defines private service ConfigMaps and owner-scoped CSI runtime classes. These are deployment inputs. See the [runtime runbook](../../../../docs/runbooks/staging-runtime-configuration.md) for provider inputs and launcher requirements.

Phase 07 now prepares `identity.yaml` in each of the seven database-owning service directories. Those files define names, scoped ServiceAccounts, and CSI SecretProviderClasses. They are not registered with Argo CD; no application Deployment is present. The GraphQL gateway directory remains README-only. See [ADR-0018](../../../../docs/adr/0018-staging-workload-secrets.md).

These directories reserve **independent deployment ownership** for the seven Go services and the GraphQL gateway. They are not referenced by any Argo CD Application, and no workload YAML has been approved. Directory creation is Git source preparation, not a deployment. The unified React frontend remains a separate Vercel build; there is no second Kubernetes web frontend.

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

For each future service slice, add a populated manifest source and dedicated Argo CD Application **only after** the dependencies are ready. Require an immutable ECR digest, dedicated namespace/ServiceAccount and least-privilege Pod Identity, owner-scoped database credential where applicable, verified TLS, private Service, readiness/liveness/startup probes, bounded resources, safe shutdown, configuration and network policy, migration Job using the separate migration role, events and logs without sensitive data, smoke tests, and rollback instructions. The service owns its database; no workload reads another service's database. Keep app configuration and AWS secret values separate.

Promote one service at a time through `gehan` → reviewed PR → `main` → Argo CD sync → smoke test. Do not put unready child Application YAML in the active `argocd/apps/` folder. Follow the [Argo CD runbook](../../../../docs/runbooks/argocd-staging.md), [RDS runbook](../../../../docs/runbooks/rds-staging.md), and each [service README](../../../../services/README.md).
