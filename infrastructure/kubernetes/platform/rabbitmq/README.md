# RabbitMQ staging source

This source defines the private staging RabbitMQ StatefulSet, encrypted gp3 Retain StorageClass, ClusterIP and headless Services, configuration, namespace, and ingress NetworkPolicy. The official RabbitMQ 4.2.9 management image is pinned by digest. Terraform separately owns EBS CSI, Pod Identity, IAM, and CNI network-policy support. Argo CD registers this directory through a dedicated restricted AppProject. See [ADR-0017](../../../../docs/adr/0017-staging-rabbitmq-persistence.md) and the [broker runbook](../../../../docs/runbooks/rabbitmq-staging.md).

The `rabbitmq-auth` Secret exists in `matchmate-messaging`, backed by AWS Secrets Manager and created outside Git. It has `username`, `password`, and `erlang-cookie` keys. Do not add a Secret manifest here. The non-root init container restores owner-only cookie permissions before RabbitMQ starts after remounting the persistent volume. The broker does not declare application exchanges or queues: each service owns durable topology declarations from its AsyncAPI contract. No public management port or AMQP endpoint is permitted.

The single replica has no AZ failover, and a retained EBS volume is not a backup. Do not mark recovery verified until the restart, redelivery, snapshot, and isolated restore drills in the runbook pass.

`bootstrap-auth.ps1` is an operator-run credential bootstrap. It requires an AWS profile authorized for this one Secrets Manager path and Kubernetes access to `matchmate-messaging`. It has no hard-coded password or cookie, and it must never be run by CI. The agent's command runner was blocked by automatic approval review while creating credentials; an operator must run and verify it before manual Argo sync.
