# Staging EKS module

This module defines the **deployed** two-zone EKS cluster for MatchMate staging. The reusable module is opt-in, and the active `staging.auto.tfvars` tracks `enable_eks = true` while the cluster exists. Operator ARN and `/32` remain in ignored local inputs.

- Kubernetes 1.36, API authentication mode, and no automatic creator-admin grant.
- Private endpoint plus a public endpoint restricted to explicit operator `/32` CIDRs.
- Cluster API, audit, authenticator, controller, and scheduler logs retained for 14 days.
- One on-demand node group across both private subnets, desired/minimum two and maximum four. Nodes use encrypted 60 GiB gp3 roots, IMDSv2, no SSH key, and no public IP.
- Managed VPC CNI with Kubernetes NetworkPolicy support and kube-proxy before nodes; CoreDNS after nodes.
- Managed EKS Pod Identity agent and EBS CSI driver, with a dedicated Pod Identity role and cluster-scoped AWS EBS CSI policy. The broker uses an encrypted gp3 StorageClass defined by Argo CD.
- Separate cluster and worker IAM roles, with a Terraform-managed operator access entry.

The worker role currently carries `AmazonEKS_CNI_Policy` so CNI can initialize. Move CNI permissions to a dedicated EKS Pod Identity role before production. Narrow the bootstrap operator's cluster-admin grant after platform roles are established. Application pods must use their own narrow identities.

This module does not create ingress, TLS, DNS, workload namespaces, databases, RabbitMQ, secrets, or deploy services. See [ADR-0014](../../../../docs/adr/0014-staging-eks-foundation.md) and [ADR-0017](../../../../docs/adr/0017-staging-rabbitmq-persistence.md).
