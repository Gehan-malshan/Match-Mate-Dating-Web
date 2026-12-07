# Staging RabbitMQ operations

**Owner:** Infrastructure/DevOps. **Cluster:** `matchmate-staging`, `ap-south-1`. **Namespace:** `matchmate-messaging`.

The broker is one private RabbitMQ 4.2.9 StatefulSet with an encrypted 8 GiB gp3 EBS claim. See [ADR-0017](../adr/0017-staging-rabbitmq-persistence.md). It is staging only and has no zone failover, automated backup, automatic secret sync, or AMQP TLS. Do not use it for production traffic.

## Bootstrap order

1. Verify `aws sts get-caller-identity --profile matchmate-terraform-staging`, both EKS workers Ready, and Argo CD root/child Synced/Healthy. Inspect `terraform plan` for only the intended Pod Identity, EBS CSI, and CNI policy changes. Apply reviewed Terraform after it is merged to `main`. Confirm all three add-ons ACTIVE.
2. Create the namespace once before broker GitOps sync: `kubectl apply -f infrastructure/kubernetes/platform/rabbitmq/namespace.yaml`. Argo CD adopts the same reviewed manifest. Keep `pod-security.kubernetes.io/enforce=restricted`.
3. Generate a strong random broker password and Erlang cookie in a private temporary directory. Store a copy in AWS Secrets Manager as `matchmate/staging/rabbitmq/auth` using a `file://` parameter; do not put the JSON on a command line or in Git. Create `rabbitmq-auth` in the namespace with keys `username`, `password`, and `erlang-cookie` using `kubectl create secret generic --from-file`. Remove temporary files immediately. The Secret must predate the StatefulSet. Use a non-`guest` username.
4. Merge the dedicated AppProject, child Application, and broker manifests to protected `main`. Argo CD reconciles them. Check `kubectl get applications -n argocd`, `kubectl get pods,pvc,svc,networkpolicy -n matchmate-messaging`, and `kubectl describe pvc data-rabbitmq-0 -n matchmate-messaging`. The PVC should be Bound and broker Ready. Never expose port 15672 with a LoadBalancer or Ingress.

## Operation and recovery

- Health: `kubectl exec -n matchmate-messaging rabbitmq-0 -- rabbitmq-diagnostics -q check_running` and `rabbitmq-diagnostics -q check_local_alarms`. Inspect pod restart count, memory/disk alarm, queue depth and oldest message age, DLQ depth, consumer count, and EBS volume health. Add centralized scraping and alert routing before application launch.
- Private management access: `kubectl port-forward -n matchmate-messaging svc/rabbitmq 15672:15672`; open `http://localhost:15672` using the stored secret. Do not paste credentials or message bodies into logs/tickets. This operator tunnel is separate from app access.
- Restart drill: publish a persistent message to a disposable durable queue, record its count, `kubectl delete pod rabbitmq-0 -n matchmate-messaging`, wait for Ready, confirm the same PVC and message count, consume and acknowledge once. A delivery before ack must redeliver after a consumer crash. Never test with a production business message.
- Backup: quiesce publishers for a consistent snapshot or follow RabbitMQ's supported backup/export procedure, identify the EBS volume from the bound PV, create an encrypted AWS EBS snapshot with restricted tags, and record the snapshot ID in the restricted operations record. A snapshot alone is not recovery evidence. Restore it to a new volume and temporary isolated broker in the same AZ; verify queue metadata and test messages before accepting the drill. Do not write snapshot IDs or credentials to the public repo.
- Failure: inspect StatefulSet events, PVC/PV events, CSI driver logs, node AZ and disk alarms. If a worker fails, the same EBS volume can reattach only within its AZ. If the AZ is unavailable, restore a snapshot in another AZ and accept RPO/RTO loss. Do not delete PVC/PV or enable Argo auto-prune to repair a pod.
- Rotate credentials: stage a new secret in Secrets Manager and Kubernetes, coordinate client connection updates, then restart the broker only after a maintenance plan. RabbitMQ default-user env vars only initialize a fresh database; changing them does **not** rotate an existing user. Use authenticated RabbitMQ user-management commands to rotate a live account, verify clients, and revoke the old password. Rotate the Erlang cookie only as a separately planned full-node operation.

## Verification record

Record the applied Terraform plan, add-on status, Git revision, Argo sync/health, pod/PVC/PV IDs, private-ingress negative test, durable queue restart/redelivery, and snapshot restore result in the deployment PR or restricted operations record. Do not mark recovery complete before an actual restore drill.
