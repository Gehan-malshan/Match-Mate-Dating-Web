# ADR-0014: Two-zone private-worker EKS staging foundation

- **Status:** Accepted and applied to staging
- **Date:** 2026-12-06
- **Owners:** Infrastructure/DevOps
- **Related issue/PR/change:** PR #24 and 2026-12-06 staging apply
- **Supersedes:** ADR-0009's deferred private-egress decision; original VPC and subnet resources remain
- **Superseded by:** None

## Context

The applied staging VPC, ECR registry, and Jenkins host do not run MatchMate. The team wants an EKS staging path to practice a production-like Kubernetes deployment. The current private subnets have no internet egress and cannot reliably bootstrap private workers or call external providers. The team is willing to consume current AWS credits for a short validation period, but wants an architecture that does not depend on one-zone routing.

## Decision drivers and options

Two NAT gateways, one per zone, provide outbound access for private nodes and survive a single-zone route failure. One NAT gateway would cost less but make both zones depend on one zone. A PrivateLink-only approach would not cover external PayHere or mail endpoints and would require more endpoints. Public worker nodes would expose more surface and complicate later migration.

## Decision

Add opt-in EKS 1.36 in the existing two-zone VPC, with two private on-demand managed workers, one same-zone NAT gateway per private route table, a private API endpoint plus public endpoint restricted to operator `/32` CIDRs, API-based EKS access, explicit operator access entry, encrypted gp3 worker volumes, IMDSv2, and control-plane logs. Pin and review inputs before each apply. Existing Jenkins and ECR remain independent and unchanged. This is staging infrastructure; no claim of application production readiness follows from a green Terraform plan.

## Trade-offs and risks

EKS control plane, two EC2 workers, two NAT gateways, EBS, public IPv4, CloudWatch logs, and traffic are billable even while application pods are idle. AWS Free Plan credits can offset eligible spend but do not make this topology cost-free. Confirm the account's actual credit balance and billing status in AWS before apply. Worker `AmazonEKS_CNI_Policy` is a bootstrap compromise; move it to dedicated CNI Pod Identity before production. The current operator gets broad cluster-admin bootstrap authority; narrow this after platform roles are established. The `/32` operator address can change and must be updated through a reviewed plan.

## Compatibility and migration

Default-off reusable module source preserved the applied VPC/Jenkins/ECR state during design. After deployment, tracked `staging.auto.tfvars` records the active non-secret Jenkins and EKS switches, versions, instance type, and AMI. Operator IAM ARN and current public `/32` remain in ignored `terraform.tfvars`; missing inputs fail validation before a fresh-checkout plan can propose deletion. EKS added NAT, IAM roles/policies, cluster, access entry, worker launch template/group, add-ons, and logs. It changes no application API, events, or schema. Workload deployment needs separate namespaces, secrets, ingress/TLS, databases, broker, observability, and service manifests. Do not use Terraform destroy while workloads or persistent volumes exist. For teardown, first remove workloads and AWS load balancers/PVs, then plan removal of EKS and NAT while preserving Jenkins, ECR, VPC, and S3 state; inspect every destroy action before applying.

## Verification and operations

`terraform fmt`, `validate`, and a refreshed staging plan passed on 2026-12-06: **21 additions, 0 changes, 0 destroys**. The saved plan was applied from merged `main`. The cluster and node group report ACTIVE; two nodes are Ready in `ap-south-1a` and `ap-south-1b` without public IPs. Their 60 GiB gp3 roots are encrypted and IMDSv2 is required. VPC CNI, kube-proxy, and two CoreDNS replicas are healthy. The private worker pulled a MatchMate GraphQL image from ECR; a temporary pod reached PayHere Sandbox over HTTPS and received HTTP 302. The smoke pods were deleted. Control-plane log streams exist. A fresh Terraform plan returned **No changes** before and after adding tracked active inputs; an override test with missing operator inputs failed validation as intended. The existing AWS budget alerts at USD 80 actual spend. A single-zone failure drill, workload deployment, narrower IAM, and full production observability remain open. If the staging cluster is retired, remove workloads first and verify targeted EKS/NAT teardown as described in the [runbook](../runbooks/eks-staging.md).

## Documentation updates

Keep Terraform root/module READMEs, architecture and implementation handbooks, and the EKS runbook aligned with the applied state.
