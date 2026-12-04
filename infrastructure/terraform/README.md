# Terraform staging scaffold

This is the Phase 2 Terraform scaffold with an S3 remote backend and a deployed two-zone staging network. The network was applied on 2026-12-04; a subsequent `terraform plan -detailed-exitcode` returned no changes. EKS, ECR, NAT, and application workloads are not defined here yet. The runtime limit, service availability, egress approach, and deployment topology still require review before adding those resources.

```text
bootstrap/              Notes for the existing remote state bucket
modules/network/        Applied two-zone VPC and subnet module
modules/registry/       Future ECR repository module
modules/eks/            Future temporary EKS lab module
environments/staging/   Staging inputs, provider, and eventual module calls
```

The staging backend uses bucket `matchmate-tfstate-gehan-matchmate` in `ap-south-1`, with S3 lockfiles. The bucket was created outside this Terraform root and verified to have versioning, blocked public access, and SSE-S3 encryption. The network module owns a VPC, four subnets, internet gateway, and route tables without NAT or EKS; see [its README](modules/network/README.md) and [ADR-0009](../../docs/adr/0009-staging-network-lab.md). Review each future plan and cost before `apply`.

For this scaffold, from the repository root run:

```powershell
terraform fmt -check -recursive infrastructure/terraform
$env:AWS_PROFILE = "matchmate-staging"
aws sts get-caller-identity --profile matchmate-staging
terraform -chdir=infrastructure/terraform/environments/staging init
terraform -chdir=infrastructure/terraform/environments/staging validate
```

`terraform init` verifies remote backend access and downloads the pinned provider; it does not create application resources. It writes a provider lock file to `environments/staging/.terraform.lock.hcl`; commit that file after reviewing it. Terraform's `.terraform` cache and state/plan/tfvars files are ignored. Copy `terraform.tfvars.example` to an ignored `terraform.tfvars` when preparing a plan and confirm `aws_region = "ap-south-1"`. Use an AWS CLI profile or short-lived credentials outside the repository; do not put access keys, account IDs, or secrets in `.tf` or `.tfvars` files.

The AWS profile needs S3 access for backend initialization and relevant AWS permissions for plans and changes. The applied network state is stored in S3; do not commit local state, plan files, or credentials. Use `terraform plan -detailed-exitcode` to detect drift. Do not run `destroy` while any dependent resource or workload exists.

