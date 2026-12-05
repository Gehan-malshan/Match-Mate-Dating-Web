# Terraform staging scaffold

This is the Phase 2 Terraform scaffold with an S3 remote backend, a deployed two-zone staging network, and eight deployed staging ECR repositories. The network and registry were applied on 2026-12-04; a subsequent Terraform plan returned no changes. EKS, NAT, and application workloads are not defined here yet. The runtime limit, service availability, egress approach, and deployment topology still require review before adding those resources.

```text
bootstrap/              Notes for the existing remote state bucket
modules/network/             Applied two-zone VPC and subnet module
modules/registry/            Applied ECR repositories and lifecycle policies
modules/jenkins-controller/  Opt-in single EC2 controller for the Free Plan lab
modules/jenkins-agent/       Default-off EC2 SSH build-agent definition
modules/eks/                 Future temporary EKS lab module
environments/staging/        Staging inputs, provider, and module calls
```

The staging backend uses bucket `matchmate-tfstate-gehan-matchmate` in `ap-south-1`, with S3 lockfiles. The bucket was created outside this Terraform root and verified to have versioning, blocked public access, and SSE-S3 encryption. The network module owns a VPC, four subnets, internet gateway, and route tables without NAT or EKS; see [its README](modules/network/README.md) and [ADR-0009](../../docs/adr/0009-staging-network-lab.md). Review each future plan and cost before `apply`.

The applied [registry module](modules/registry/README.md) owns eight private ECR repositories with immutable tags and an untagged-image lifecycle policy. The staging root also owns Basic scan on push for `matchmate/staging/*` at the AWS account-and-region registry level. See [ADR-0010](../../docs/adr/0010-staging-ecr-registry.md). No images have been pushed by this Terraform configuration.

The [Jenkins controller module](modules/jenkins-controller/README.md) remains **disabled by default**, but this staging environment opted in through ignored `terraform.tfvars` and deployed one `t3.small` controller in `ap-south-1a` on 2026-12-05. It has no inbound rules, SSM access, zero Jenkins build executors, and no ECR push authority. A separate Linux agent is connected over private SSH. A subsequent staging plan reported no drift. See [ADR-0011](../../docs/adr/0011-staging-jenkins-controller.md) and the [controller runbook](../../docs/runbooks/jenkins-ec2-controller.md) for the backup and restore evidence.

The [Jenkins agent module](modules/jenkins-agent/README.md) remains **default-off** in source but is enabled in ignored staging `terraform.tfvars`. On 2026-12-05, Terraform applied one `t3.small` agent, its encrypted 30 GiB gp3 volume, SSM-only IAM role, private TCP 22 ingress **from the controller security group**, and matching controller egress **to the agent security group** (6 adds, 1 in-place change, 0 destroys). There is no public SSH or controller port 8080 ingress. Linux validation build #5 passed on the connected agent; the Windows job remains the active ECR publisher. See [ADR-0012](../../docs/adr/0012-staging-jenkins-agent.md) and the [agent runbook](../../docs/runbooks/jenkins-ec2-agent.md).

As of 2026-12-04, formatting and validation pass. A read-only staging plan after application shows **no changes**. AWS reports eight immutable AES-256 repositories and the intended Basic scan-on-push filter. Review future plans before applying changes.

For this scaffold, from the repository root run:

```powershell
terraform fmt -check -recursive infrastructure/terraform
$env:AWS_PROFILE = "matchmate-staging"
aws sts get-caller-identity --profile matchmate-staging
terraform -chdir=infrastructure/terraform/environments/staging init
terraform -chdir=infrastructure/terraform/environments/staging validate
```

`terraform init` verifies remote backend access and downloads the pinned provider; it does not create application resources. It writes a provider lock file to `environments/staging/.terraform.lock.hcl`; commit that file after reviewing it. Terraform's `.terraform` cache and state/plan/tfvars files are ignored. Copy `terraform.tfvars.example` to an ignored `terraform.tfvars` when preparing a plan and confirm `aws_region = "ap-south-1"`. Use an AWS CLI profile or short-lived credentials outside the repository; do not put access keys, account IDs, or secrets in `.tf` or `.tfvars` files.

The AWS profile needs S3 access for backend initialization and relevant AWS permissions for plans and changes. The profile must resolve to a scoped IAM user or role, never the root identity. The applied network state is stored in S3; do not commit local state, plan files, or credentials. Use `terraform plan -detailed-exitcode` to detect drift. Do not run `destroy` while any dependent resource or workload exists.

