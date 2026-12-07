# RabbitMQ staging source

This source defines the private staging RabbitMQ StatefulSet, encrypted gp3 Retain StorageClass, ClusterIP and headless Services, configuration, namespace, and ingress NetworkPolicy. The official RabbitMQ 4.2.9 management image is pinned by digest. Terraform separately owns EBS CSI, Pod Identity, IAM, and CNI network-policy support. Argo CD registers this directory through a dedicated restricted AppProject. See [ADR-0017](../../../../docs/adr/0017-staging-rabbitmq-persistence.md) and the [broker runbook](../../../../docs/runbooks/rabbitmq-staging.md).

The `rabbitmq-auth` Secret must exist in `matchmate-messaging` before Argo CD starts the pod. Its `username`, `password`, and `erlang-cookie` keys are created outside Git and backed by AWS Secrets Manager. Do not add a Secret manifest here. The broker does not declare application exchanges or queues: each service owns durable topology declarations from its AsyncAPI contract. No public management port or AMQP endpoint is permitted.

The single replica has no AZ failover, and a retained EBS volume is not a backup. Do not mark recovery verified until the restart, redelivery, snapshot, and isolated restore drills in the runbook pass.
