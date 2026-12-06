# EKS staging operations

**Owner:** Infrastructure/DevOps

**Last verified:** 2026-12-06

**Scope:** `matchmate-staging` in `ap-south-1`; no MatchMate application workloads are deployed yet.

## Current topology and cost

Terraform owns an EKS 1.36 control plane, one managed on-demand node group with two private `m7i-flex.large` workers across `ap-south-1a` and `ap-south-1b`, one NAT gateway in each zone, private default routes to same-zone NAT, API endpoint public access restricted to the operator `/32` plus private access, VPC CNI/kube-proxy/CoreDNS, and 14-day control-plane logs. Tracked `staging.auto.tfvars` records `enable_eks = true` and the active Jenkins inputs; keep it aligned with deployed resources.

The EKS control plane, workers, two NAT gateways, EBS, public IPv4, logs, and traffic are billable while running. The existing AWS budget sends an alert at USD 80 actual spend; it is an **alert, not a spending cap**. Check Billing and credits daily while using the cluster. Do not assume credits fully cover every charge.

## Access and health checks

From the repository root in PowerShell:

```powershell
$env:AWS_PROFILE = "matchmate-terraform-staging"
aws sts get-caller-identity --profile matchmate-terraform-staging
aws eks update-kubeconfig --name matchmate-staging --region ap-south-1 --profile matchmate-terraform-staging
kubectl config current-context
kubectl get nodes -L topology.kubernetes.io/zone
kubectl get pods -n kube-system
aws eks describe-nodegroup --cluster-name matchmate-staging --nodegroup-name matchmate-staging-on-demand --region ap-south-1 --profile matchmate-terraform-staging --query "nodegroup.{Status:status,Health:health.issues}"
```

The expected state is two Ready nodes, one per zone, and healthy `aws-node`, `kube-proxy`, and two CoreDNS pods. The node group and cluster should report ACTIVE. If your ISP public IP changes, update the ignored `eks_public_access_cidrs` `/32` through a reviewed Terraform plan before using `kubectl`; never open the API to `0.0.0.0/0`.

Control-plane logs are in CloudWatch log group `/aws/eks/matchmate-staging/cluster`. Check EKS/EC2 health issues, node events (`kubectl describe node`), `kube-system` pod events and logs, and NAT gateway metrics. Avoid storing tokens, customer data, or full provider callbacks in incident notes.

## Drift and planned changes

The S3 backend is `matchmate-tfstate-gehan-matchmate`, key `staging/terraform.tfstate`. Tracked `staging.auto.tfvars` contains active Jenkins/EKS deployment choices; ignored `terraform.tfvars` contains only operator-specific inputs such as the IAM ARN and current `/32`. A fresh checkout without those operator inputs must fail planning. From the repository root:

```powershell
$env:AWS_PROFILE = "matchmate-terraform-staging"
terraform -chdir=infrastructure/terraform/environments/staging init -lockfile=readonly
terraform -chdir=infrastructure/terraform/environments/staging validate
terraform -chdir=infrastructure/terraform/environments/staging plan -detailed-exitcode
```

Exit code 0 means no changes, 2 means proposed changes, and 1 means an error. Inspect every plan before apply; investigate any unexpected Jenkins, ECR, VPC, or EKS replacement. Never delete state or use `terraform destroy` on the shared staging root.

## Recovery and escalation

- **Node group DEGRADED or node NotReady:** Inspect `aws eks describe-nodegroup` health issues, `kubectl describe node`, EC2 status, subnet free IPs, and NAT routes. Do not recreate the node group before identifying the cause; it can disrupt workloads.
- **CoreDNS or CNI unhealthy:** Inspect `kubectl get pods -n kube-system`, pod events/logs, addon health via `aws eks describe-addon`, node IAM role policy attachments, and NAT reachability.
- **Cannot reach Kubernetes API:** Confirm `aws sts get-caller-identity`, EKS cluster ACTIVE, the current public IP `/32`, the EKS access entry, and the selected kubeconfig context. Avoid broadening the endpoint CIDR as a shortcut.
- **Unexpected spend:** Check AWS Billing, EC2, NAT, EKS, CloudWatch, and load-balancer usage by region. Budget alerts are delayed and do not stop charges. Escalate before deploying more workloads.

Preserve Terraform plan output, AWS resource IDs, EKS health issues, and timestamps when escalating; do not paste credentials or customer data into tickets.

## Retirement procedure, only when approved

First remove application workloads, ingress/load balancers, Kubernetes persistent volumes, and any add-ons created outside this Terraform root. Confirm `kubectl get all -A` has no application workloads and check AWS for orphaned load balancers, disks, and IP allocations. Back up any required application data through its owner service.

Change `enable_eks = false` in tracked `staging.auto.tfvars` through a reviewed PR **while keeping Jenkins inputs unchanged**. Generate a saved plan and review that it removes only the EKS module and its two NAT gateways, Elastic IPs, and private default routes; it must preserve the VPC, ECR, Jenkins, and S3 backend. Obtain approval for the exact destructive plan before applying it. Afterward confirm `aws eks list-clusters` no longer includes `matchmate-staging`, both NAT gateways and Elastic IPs are gone, and a fresh Terraform plan has no changes. Never delete the remote-state bucket in this procedure.

## Remaining platform work

On 2026-12-07, a private Multi-AZ RDS PostgreSQL plan passed Terraform validation, but AWS rejected `CreateDBInstance` with `FreeTierRestrictionError` because this account is on the Free Plan. AWS Free Tier RDS permits only Single-AZ deployments. The user chose to keep the Free Plan, so PR #28 reverted the RDS configuration and a reviewed plan removed all 13 supporting resources created by the failed apply. No RDS instance, DB subnet group, service database, or secret was created. Terraform then reported **No changes**; EKS, its nodes, Jenkins, and ECR remained intact. Do not re-enable Multi-AZ RDS on this account unless the account-plan decision changes. See [AWS RDS Free Tier limits](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Welcome.html#FreeTier).

Single-AZ RDS is now applied under the Free Plan; see [ADR-0015](../adr/0015-staging-single-az-postgres.md) and [RDS operations](rds-staging.md). Complete broker infrastructure, workload-scoped secret access, ingress/TLS/DNS, workload manifests, GitOps and rollout policy, service-level health checks, metrics/traces/alerts, backup/restore tests, least-privilege pod identities, and a single-zone failure drill. Passing this infrastructure smoke check does not establish application production readiness.
