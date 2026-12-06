# Staging EKS module

This module defines a two-zone EKS cluster for MatchMate staging. It is **defined and planned, not deployed**. The staging root enables it only with `enable_eks = true`.

- Kubernetes 1.36, API authentication mode, and no automatic creator-admin grant.
- Private endpoint plus a public endpoint restricted to explicit operator `/32` CIDRs.
- Cluster API, audit, authenticator, controller, and scheduler logs retained for 14 days.
- One on-demand node group across both private subnets, desired/minimum two and maximum four. Nodes use encrypted 60 GiB gp3 roots, IMDSv2, no SSH key, and no public IP.
- Managed VPC CNI and kube-proxy before nodes; CoreDNS after nodes.
- Separate cluster and worker IAM roles, with a Terraform-managed operator access entry.

The worker role currently carries `AmazonEKS_CNI_Policy` so CNI can initialize. Move CNI permissions to a dedicated EKS Pod Identity role before production. Narrow the bootstrap operator's cluster-admin grant after platform roles are established. Application pods must use their own narrow identities.

This module does not create ingress, TLS, DNS, workload namespaces, databases, RabbitMQ, secrets, or deploy services. See [ADR-0014](../../../../docs/adr/0014-staging-eks-foundation.md).
