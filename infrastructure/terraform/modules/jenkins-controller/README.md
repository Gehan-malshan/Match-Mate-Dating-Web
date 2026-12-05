# Staging Jenkins controller module

This module defines **one** Ubuntu amd64 Jenkins controller for the AWS Free Plan learning lab. It does not install Jenkins, run builds, create a build agent, grant ECR access, expose the UI, or create a workload platform. The staging root keeps the module disabled by default; see [the setup runbook](../../../../docs/runbooks/jenkins-ec2-controller.md) and [ADR-0011](../../../../docs/adr/0011-staging-jenkins-controller.md).

The instance uses the first existing public staging subnet and explicitly requests a public IPv4 address because the subnet disables automatic assignment. Its security group has no ingress, with outbound TCP 80/443 for package repositories and AWS Systems Manager. The EC2 role has only `AmazonSSMManagedInstanceCore`. The root volume is encrypted gp3 and is deleted on termination. IMDSv2 is required, and T3 CPU credits use `standard` mode to avoid unlimited-mode surplus charges. The instance has no SSH key pair. Access shell and the Jenkins UI only through Session Manager; a later agent and network policy must be reviewed separately.

An instance precondition rejects the AWS account root identity when the module is enabled. Use a scoped infrastructure user or role for Terraform; the controller's SSM role is not the Terraform operator identity.

Inputs require a reviewed, **pinned** Ubuntu 24.04 amd64 AMI ID. Terraform verifies Canonical ownership, image name, x86 architecture, and EBS root device. Do not use a moving latest-AMI data source for the running controller: an AMI update would otherwise propose replacement. Check region and Free Plan eligibility before enabling the module. The fixed `t3.small`/30 GiB defaults bound this first learning slice; 2 GiB RAM is for an idle/light controller, not the MatchMate Docker/Playwright build workload.

On termination the root volume and Jenkins home are lost. Before creating real jobs or credentials, establish and test a protected backup and key recovery process. Stopping the instance does not remove EBS storage usage. Disable this module only after backing up and reviewing the destruction plan; it shares state with the existing network and registry.
