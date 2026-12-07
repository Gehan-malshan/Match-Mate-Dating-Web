# RabbitMQ staging source

Reserved for a separate messaging deployment slice. No chart, persistent volume, broker credentials, or Argo CD Application has been approved here. Before registration, pin a reviewed release, install EBS CSI with scoped IAM, use private networking and credential delivery, define durable exchanges/queues/DLQ from the AsyncAPI contracts, and prove restart, redelivery, backup, and recovery. A single staging broker has no zone failover. See [architecture](../../../../docs/architecture/README.md) and [EKS operations](../../../../docs/runbooks/eks-staging.md).
