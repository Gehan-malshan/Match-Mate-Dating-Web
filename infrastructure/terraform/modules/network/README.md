# Staging network module

This module defines an EKS-compatible **staging learning network**. It was applied through the staging root on 2026-12-04 and a fresh plan reported no drift. The topology is recorded in [ADR-0009](../../../../docs/adr/0009-staging-network-lab.md).

| Component | Configuration |
|---|---|
| VPC | `10.40.0.0/16`, DNS support and hostnames enabled |
| Zone 1 | Public `10.40.0.0/24`, private `10.40.10.0/24` |
| Zone 2 | Public `10.40.1.0/24`, private `10.40.11.0/24` |
| Public routing | Shared route table with `0.0.0.0/0` to an internet gateway |
| Private routing | One route table per zone, VPC-local route only |
| Public IP assignment | Disabled on all four subnets |
| EKS discovery tags | `kubernetes.io/role/elb=1` on public and `kubernetes.io/role/internal-elb=1` on private subnets |

The first two available zone names in the selected AWS region are chosen in sorted order. No NAT gateway, endpoint, EKS cluster, node, or security group is created. Private subnets have no outbound internet path; do not put EKS nodes or applications there until their AWS and external-provider egress needs and cost are designed. The module exports the VPC ID, public/private subnet IDs, and selected zones.

Run `terraform fmt -check -recursive infrastructure/terraform`, `terraform -chdir=infrastructure/terraform/environments/staging init`, and `terraform -chdir=infrastructure/terraform/environments/staging validate` from the repository root. Plans need `aws_region=ap-south-1` and the `matchmate-staging` AWS profile. Review the plan and cost before each future apply. The S3 state bucket is outside this module and must not be destroyed with the staging network.
