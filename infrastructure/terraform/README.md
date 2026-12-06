# Terraform staging scaffold

This Terraform root has an S3 remote backend, an applied two-zone staging network, eight applied ECR repositories, and the existing Jenkins host. An opt-in EKS and private-egress foundation is now defined and has been planned, but **has not been applied**. No MatchMate application workload is deployed by this root.

```text
bootstrap/              Notes for the existing remote state bucket
modules/network/             Applied two-zone VPC and subnet module
modules/registry/            Applied ECR repositories and lifecycle policies
modules/jenkins-controller/  Opt-in single EC2 controller for the Free Plan lab
modules/jenkins-agent/       Default-off EC2 SSH build-agent definition
modules/eks/                 Opt-in private-worker EKS staging module
environments/staging/        Staging inputs, provider, and module calls
```

The staging backend uses bucket `matchmate-tfstate-gehan-matchmate` in `ap-south-1`, with S3 lockfiles. The bucket was created outside this Terraform root and verified to have versioning, blocked public access, and SSE-S3 encryption. The applied network has a VPC, four subnets, internet gateway, and route tables without NAT. Enabling EKS would add two same-zone NAT gateways and routes without replacing the current network; see [ADR-0014](../../docs/adr/0014-staging-eks-foundation.md). Review each plan and cost before `apply`.

The applied [registry module](modules/registry/README.md) owns eight private ECR repositories with immutable tags and an untagged-image lifecycle policy. The staging root also owns Basic scan on push for `matchmate/staging/*` at the AWS account-and-region registry level. See [ADR-0010](../../docs/adr/0010-staging-ecr-registry.md). No images have been pushed by this Terraform configuration.

The [Jenkins controller module](modules/jenkins-controller/README.md) remains **disabled by default**, but staging enables it in ignored `terraform.tfvars`. The original `t3.small` controller was resized **in place** on 2026-12-05 to `m7i-flex.large` for a trusted local-agent learning lab. Its instance ID, encrypted volume, SSM-only role, no-inbound security group, and zero built-in Jenkins executors were preserved. Jenkins uses loopback port 18088; a separate Unix account on the same host provides one SSH build executor. The older application startup restore drill and a pre-resize snapshot are verified. See [ADR-0013](../../docs/adr/0013-single-host-jenkins-lab.md) and the [single-host runbook](../../docs/runbooks/jenkins-single-host.md).

The [Jenkins agent module](modules/jenkins-agent/README.md) remains **default-off** in source. Staging temporarily enabled it for the separate `t3.small` agent, where Linux validation build #5 passed. After the single-host local agent passed build #8, staging set `enable_jenkins_agent = false` and retired the old instance, IAM role/profile, security group, and private SSH rules. The old volume's encrypted rollback snapshot completed before removal. A saved-plan SG dependency required clearing an exact rule; the final fresh Terraform plan returned **No changes**, with the controller, network, and ECR preserved. The Windows job remains the ECR publisher. The separate module remains available for a future reviewed topology; see historical [ADR-0012](../../docs/adr/0012-staging-jenkins-agent.md) and current [ADR-0013](../../docs/adr/0013-single-host-jenkins-lab.md).

On 2026-12-06, formatting and validation passed. A refreshed plan with EKS enabled showed **21 additions, 0 changes, 0 destroys**. It was not applied. The current AWS state remains the network, registry, and Jenkins host.

To reproduce the EKS plan, set `AWS_PROFILE=matchmate-terraform-staging`, copy and review `terraform.tfvars.example` into ignored `terraform.tfvars`, and set `enable_eks = true`, an operator IAM user/role ARN, and your current public IPv4 `/32`. Keep the Jenkins inputs already present in the ignored file. Run `terraform -chdir=infrastructure/terraform/environments/staging plan` and inspect every action. A changed operator IP requires a new plan. Do not use `terraform apply` until the ADR, live cost/credits, version/add-on support, and operator access have been reviewed. The cluster, two workers, NAT gateways, EBS, CloudWatch, and public IPv4 all consume paid resources; AWS credits may offset eligible charges. This infrastructure alone does not host the website or backend services. See the [EKS module](modules/eks/README.md) for boundaries and the [staging deployment guide](../../docs/implementation/README.md) for remaining work.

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

