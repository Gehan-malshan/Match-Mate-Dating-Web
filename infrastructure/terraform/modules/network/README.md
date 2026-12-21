# Staging network module

The nat_gateway_count input defaults to two. The non-HA staging rebuild sets it to one and routes both private subnet defaults through the first zone. This removes egress zone redundancy. Mock-provider tests cover the single-gateway behavior.

This module defines the applied two-zone staging network. The original VPC/subnets were applied on 2026-12-04; same-zone NAT egress was added on 2026-12-06 for private EKS workers. The decisions are recorded in [ADR-0009](../../../../docs/adr/0009-staging-network-lab.md) and [ADR-0014](../../../../docs/adr/0014-staging-eks-foundation.md).

| Component | Configuration |
|---|---|
| VPC | `10.40.0.0/16`, DNS support and hostnames enabled |
| Zone 1 | Public `10.40.0.0/24`, private `10.40.10.0/24` |
| Zone 2 | Public `10.40.1.0/24`, private `10.40.11.0/24` |
| Database zones | Isolated `10.40.20.0/24` and `10.40.21.0/24`, each with VPC-local routing only when RDS is enabled |
| Public routing | Shared route table with `0.0.0.0/0` to an internet gateway |
| Private routing | One route table per zone; each now has `0.0.0.0/0` to a NAT gateway in the same zone |
| Public IP assignment | Disabled on all subnets |
| EKS discovery tags | `kubernetes.io/role/elb=1` on public and `kubernetes.io/role/internal-elb=1` on private subnets |

The first two available zone names in the selected AWS region are chosen in sorted order. With `enable_private_egress = false`, private subnets keep VPC-local routing only. When enabled, Terraform adds one public NAT gateway and Elastic IP per zone, plus each private route table's default route to its same-zone gateway. This gives private nodes outbound access for ECR, AWS APIs, PayHere, and mail providers, while keeping them without public IPs. NAT hourly, traffic, and public IPv4 charges apply. The module exports VPC, subnet, zone, and NAT IDs. No cluster, node, or application workload is created by this module.

Run `terraform fmt -check -recursive infrastructure/terraform`, `terraform -chdir=infrastructure/terraform/environments/staging init`, and `terraform -chdir=infrastructure/terraform/environments/staging validate` from the repository root. Plans need `aws_region=ap-south-1` and the `matchmate-terraform-staging` AWS profile. Keep ignored `terraform.tfvars` aligned with active EKS and Jenkins resources. Review the plan and cost before each future apply. The S3 state bucket is outside this module and must not be destroyed with the staging network.
