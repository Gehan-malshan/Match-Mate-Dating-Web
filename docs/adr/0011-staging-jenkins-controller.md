# ADR-0011: Opt-in EC2 Jenkins controller for the staging lab

- **Status:** Accepted and deployed for staging; Linux agent and pipeline migration pending
- **Date:** 2026-12-05
- **Owners:** Infrastructure/DevOps
- **Related change:** Phase 1 cloud Jenkins controller
- **Supersedes:** None
- **Superseded by:** None

## Context

MatchMate's Jenkins job currently runs on a local Windows installation and publishes eight staging images to ECR. Build #13 published all eight single-image manifests; each tagged image completed ECR Basic scanning with zero reported findings. The user wants a cloud-hosted CI learning environment within their AWS Free Plan. The existing Terraform root owns a two-zone staging VPC, ECR repositories, and S3 state. The public subnets have internet routes but disable automatic public IP assignment; private subnets have no egress. The Jenkinsfile is Windows-specific and must not be run unchanged on Linux.

## Decision

Define one opt-in `t3.small` Ubuntu 24.04 amd64 Jenkins **controller** in the staging Terraform root. Use a reviewed, pinned AMI ID, the first existing public subnet, an explicitly assigned public IPv4 address, encrypted 30 GiB gp3 root volume, IMDSv2, T3 `standard` CPU credit mode, and a security group with no ingress and outbound TCP 80/443 for package and SSM access. [ADR-0012](0012-staging-jenkins-agent.md) later adds optional private TCP 22 egress only to the build-agent security group. Grant the instance role only `AmazonSSMManagedInstanceCore`. Use Session Manager for shell and local UI port forwarding. Do not give the controller ECR push credentials or run MatchMate builds on it. The module is disabled by default, so ordinary staging plans do not create recurring EC2 usage.

A later change may add a separate build agent and port the pipeline to Linux. It must design agent connection, Docker privileges, least-privilege ECR push identity, backup, and cost before use. Terraform manages infrastructure; Jenkins is installed through the runbook in this phase. No Jenkins workload or service deployment is included.

## Alternatives considered

- **Two always-on EC2 instances immediately:** rejected for the first Free Plan slice because credit usage and build-agent sizing have not been measured.
- **Run builds on a single small controller:** rejected because the MatchMate Compose, Playwright, and eight-image job needs more resources and exposes controller data to build scripts.
- **Public port 8080/SSH:** rejected; Session Manager gives private administration without inbound rules.
- **Moving latest AMI:** rejected because an upstream image update could cause an unplanned replacement.

## Consequences and limits

The controller is accessible only while an authorized operator has a Session Manager session. GitHub webhooks need a later, reviewed HTTPS ingress or relay design; manual builds remain possible after agent migration. The public IPv4 address, EBS volume, and running instance consume Free Plan credits or billed usage according to account status. `t3.small` has 2 GiB RAM and is not approved as a build node. A stopped instance retains EBS usage. The root volume is deleted on termination, so an encrypted backup and separately protected Jenkins controller key are required before real credentials/jobs are migrated. The controller role cannot push to ECR.

## Compatibility, security, and verification

The module changes no application API, event, database, or current local Jenkins job. Its default-off state preserves existing staging resources. Before apply, confirm a non-root AWS identity, Free Plan credit balance and expiration, AMI eligibility, and a Terraform plan containing only the intended controller additions with no network/ECR drift. Validate Terraform offline. After apply, check the instance identity, metadata settings, encrypted volume, no-ingress security group, SSM access, Jenkins service, and billing usage. Roll back by disabling the module only after preserving Jenkins home and reviewing the destruction plan; never destroy the shared staging root to remove this instance.

## Open questions

- **Infrastructure owner:** continue monitoring EC2/EBS/public-IP credit usage; the Free Plan, non-root identity, and pinned Ubuntu AMI were reviewed before deployment.
- **CI owner:** the separate Linux agent from [ADR-0012](0012-staging-jenkins-agent.md) is deployed and online; complete capacity checks, Linux pipeline validation, trusted ECR migration, GitHub trigger, and recurring controller backup schedule before moving the publishing job.
- **Security owner:** replace the lab's AWS-managed Parameter Store encryption key with a customer-managed key and narrow recovery access before production credentials are stored.
