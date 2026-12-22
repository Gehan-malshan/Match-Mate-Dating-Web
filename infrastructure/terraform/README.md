# Terraform staging infrastructure

The default remains online. Only the [lifecycle scripts](../../docs/runbooks/disposable-staging.md) coordinate `park_website`, controller and EKS retirement, database teardown, the offline GitHub release signal, and removing S3 state. Never apply a normal plan against an empty backend while parked.

Current topology clarification — the Spot rebuild uses one managed private worker and one NAT gateway, with a two-zone EKS control-plane subnet configuration. Earlier multi-worker phase descriptions below are historical. See the [deployment walkthrough](../../docs/deployment/README.md).

The current non-HA rebuild recreates deleted state and imports surviving network, IAM and RDS support objects using temporary import blocks. Their completed imports now live in remote state. It selects Spot Jenkins with retained encrypted storage, one single-zone Spot worker, one NAT and Single-AZ RDS. Follow [the rebuild runbook](../../docs/runbooks/spot-rebuild.md). Earlier deployment records below are historical.

On 2026-12-10 the EKS cluster, its workload identities, and both NAT gateways were retired. The S3 backend, staging VPC and subnets, nine ECR repositories, stopped Jenkins host, private Single-AZ RDS instance, and runtime secret containers were retained. See the [retirement and recovery runbook](../../docs/runbooks/eks-staging.md#retirement-procedure-only-when-approved).

A 2026-12-07 Multi-AZ RDS attempt was blocked by AWS Free Plan restrictions, and its partial support resources were removed. The reviewed Single-AZ plan then added 14 resources with no updates/deletes; RDS reached `available` and a fresh Terraform plan reported no changes. Seven service databases and distinct roles were bootstrapped outside Terraform. The instance has no zone standby or failover.

```text
bootstrap/              Notes for the existing remote state bucket
modules/network/             Applied two-zone VPC and subnet module
modules/registry/            Applied ECR repositories and lifecycle policies
modules/jenkins-controller/  Opt-in single EC2 controller for the Free Plan lab
modules/jenkins-agent/       Default-off EC2 SSH build-agent definition
modules/eks/                 Opt-in private-worker EKS staging module
modules/postgres/            Private Single-AZ RDS PostgreSQL instance
environments/staging/        Staging inputs, provider, and module calls
```

The staging backend uses bucket `matchmate-tfstate-gehan-matchmate` in `ap-south-1`, with S3 lockfiles. The bucket was created outside this Terraform root and verified to have versioning, blocked public access, and SSE-S3 encryption. The retained network has public, private and database subnets. With EKS disabled, the two NAT gateways and private default routes are absent. Review each plan and cost before `apply`.

The applied [registry module](modules/registry/README.md) owns eight private ECR repositories with immutable tags and an untagged-image lifecycle policy. The staging root also owns Basic scan on push for `matchmate/staging/*` at the AWS account-and-region registry level. See [ADR-0010](../../docs/adr/0010-staging-ecr-registry.md). No images have been pushed by this Terraform configuration.

The [Jenkins controller module](modules/jenkins-controller/README.md) remains **disabled by default**, but staging enables it in ignored `terraform.tfvars`. The original `t3.small` controller was resized **in place** on 2026-12-05 to `m7i-flex.large` for a trusted local-agent learning lab. Its instance ID, encrypted volume, SSM-only role, no-inbound security group, and zero built-in Jenkins executors were preserved. Jenkins uses loopback port 18088; a separate Unix account on the same host provides one SSH build executor. The older application startup restore drill and a pre-resize snapshot are verified. See [ADR-0013](../../docs/adr/0013-single-host-jenkins-lab.md) and the [single-host runbook](../../docs/runbooks/jenkins-single-host.md).

The [Jenkins agent module](modules/jenkins-agent/README.md) remains **default-off** in source. Staging temporarily enabled it for the separate `t3.small` agent, where Linux validation build #5 passed. After the single-host local agent passed build #8, staging set `enable_jenkins_agent = false` and retired the old instance, IAM role/profile, security group, and private SSH rules. The old volume's encrypted rollback snapshot completed before removal. A saved-plan SG dependency required clearing an exact rule; the final fresh Terraform plan returned **No changes**, with the controller, network, and ECR preserved. The Windows job remains the ECR publisher. The separate module remains available for a future reviewed topology; see historical [ADR-0012](../../docs/adr/0012-staging-jenkins-agent.md) and current [ADR-0013](../../docs/adr/0013-single-host-jenkins-lab.md).

On 2026-12-06, formatting and validation passed. The reviewed EKS foundation plan showed **21 additions, 0 changes, 0 destroys** and was applied from merged `main`. Both private nodes are Ready in separate zones; CNI, kube-proxy, and CoreDNS are healthy. Private ECR image pull and PayHere Sandbox HTTPS egress passed. Phase 6 applied EBS CSI, Pod Identity, a scoped driver IAM role, and CNI NetworkPolicy support; see [ADR-0017](../../docs/adr/0017-staging-rabbitmq-persistence.md) and the [broker runbook](../../docs/runbooks/rabbitmq-staging.md).

The tracked `staging.auto.tfvars` records deployed, non-secret choices for EKS and Jenkins. An ignored operator-local `terraform.tfvars` supplies the IAM user/role ARN and current public IPv4 `/32`; without those inputs a fresh-checkout plan fails instead of proposing cluster deletion. If the operator IP changes, review a plan to update the endpoint CIDR before attempting `kubectl`. The cluster, two workers, NAT gateways, EBS, CloudWatch, and public IPv4 consume paid resources while running. This infrastructure alone does not host the website or backend services. See the [EKS module](modules/eks/README.md), [runbook](../../docs/runbooks/eks-staging.md), and [staging implementation guide](../../docs/implementation/README.md).

For this scaffold, from the repository root run:

```powershell
terraform fmt -check -recursive infrastructure/terraform
$env:AWS_PROFILE = "matchmate-terraform-staging"
aws sts get-caller-identity --profile matchmate-terraform-staging
terraform -chdir=infrastructure/terraform/environments/staging init
terraform -chdir=infrastructure/terraform/environments/staging validate
```

`terraform init` verifies remote backend access and downloads the pinned provider; it does not create application resources. It writes a provider lock file to `environments/staging/.terraform.lock.hcl`; commit that file after reviewing it. Terraform's `.terraform` cache and state/plan files are ignored. The explicit `staging.auto.tfvars` is tracked; operator-local `terraform.tfvars` remains ignored. Copy `terraform.tfvars.example` to the ignored file and fill only the operator inputs. Use an AWS CLI profile or short-lived credentials outside the repository; never put access keys or secrets in Git.

The AWS profile needs S3 access for backend initialization and relevant AWS permissions for plans and changes. The profile must resolve to a scoped IAM user or role, never the root identity. The applied network state is stored in S3; do not commit local state, plan files, or credentials. Use `terraform plan -detailed-exitcode` to detect drift. Do not run `destroy` while any dependent resource or workload exists.

