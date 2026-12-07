# Staging platform source

The active `bootstrap/` child holds a non-sensitive GitOps check ConfigMap. The other directories are **planning locations**, not registered Argo CD Applications. Adding files there alone does not deploy them.

| Directory | Owner and required gate |
|---|---|
| `rabbitmq/` | Messaging: choose and pin a maintained chart/image, private credentials, persistent storage, queues/DLQ, and recovery evidence. |
| `secrets/` | Security/platform: establish workload-specific Pod Identity and Secrets Manager delivery without plaintext secrets in Git. |
| `ingress/` | Edge: AWS Load Balancer Controller IAM, HTTPS certificate, DNS, rate limits, and private backend policy. |
| `observability/` | Operations: metrics, traces, logs, alert ownership, retention, and cost limits. |

Each platform component gets its own manifest source, AppProject/destination scope, operations runbook, rollout, and rollback review before being referenced from `argocd/apps/`.
