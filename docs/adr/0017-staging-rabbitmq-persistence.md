# ADR-0017: Private persistent staging RabbitMQ

- **Status:** Accepted and applied to staging
- **Date:** 2026-12-07
- **Owners:** Infrastructure/DevOps

## Context

EKS has two private workers but no dynamic EBS driver or broker. The application publishes completed facts to RabbitMQ. This phase needs a recoverable, private staging broker without placing credentials in Git or Terraform state. AWS Free Plan blocks the desired Multi-AZ RDS topology; a three-node broker is also outside this staging scope.

## Decision

Terraform installs the managed EKS Pod Identity agent and EBS CSI add-on, with a dedicated Pod Identity role carrying the AWS cluster-scoped EBS CSI policy. The VPC CNI enables Kubernetes NetworkPolicy support. Argo CD tracks one RabbitMQ StatefulSet in `matchmate-messaging` on encrypted gp3 EBS, a Retain StorageClass, ClusterIP services, restricted ingress policy, and pinned official image digest. The root GitOps Application may register the broker through a dedicated AppProject limited to this repository and namespace. Automatic pruning remains off.

Generate broker credentials outside Git, save them in AWS Secrets Manager, and bootstrap the matching namespaced Kubernetes Secret before the first broker sync. The Secret is not owned by Argo CD. After the credential, restart, and restore checks passed, enable Argo CD self-healing for the broker; retain `prune: false`. A non-root init container corrects the permissions of an existing Erlang cookie on each volume mount before RabbitMQ starts; Kubernetes `fsGroup` otherwise makes a persisted cookie group-readable on restart. Manual credential sync is an interim staging procedure requiring documented rotation; workload identity and automated secret delivery must be completed before production. Only future explicitly labeled client namespaces may access AMQP. The management endpoint is private and accessible to operators through authenticated port forwarding, never a public Service. Services declare their own durable exchanges, queues, and DLQs from AsyncAPI; the broker does not fabricate application topology at bootstrap.

## Consequences

This single replica survives a pod restart and reschedule in the same AZ while its EBS volume is available. It has **no zone failover**; EBS cannot reattach across AZs. A retained volume is not a backup. Take an encrypted EBS snapshot and perform a controlled restore drill before treating the broker as recoverable. NetworkPolicy covers ingress to the broker, but future clients also need reviewed egress and namespace labels. AMQP is currently unencrypted inside the private cluster; TLS and distinct per-service credentials remain production gates. Avoid assuming persistent messages survive a publisher that never requested confirms or non-durable queue declarations.

## Verification and rollback

Require Terraform plan with no destruction, healthy add-ons, live gp3 PVC, a ready broker, private Service and effective denied ingress from an unlabeled namespace. Declare a disposable durable queue with a DLQ, publish a persistent test message, restart the pod, consume and acknowledge once, and check retained data. Snapshot/restore evidence is recorded in the broker runbook. Roll back a bad Git manifest by reverting `main`; do not delete the PVC, PV, Secret, or snapshot. Reverting the EBS CSI add-on while the PVC exists is unsafe and requires a separate migration plan.
