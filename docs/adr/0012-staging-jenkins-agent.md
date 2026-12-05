# ADR-0012: Optional separate Jenkins build agent for the staging lab

- **Status:** Accepted and deployed in staging; validation run and ECR migration pending
- **Date:** 2026-12-05
- **Owners:** Infrastructure/DevOps and CI
- **Related change:** Phase 2 cloud Jenkins agent definition
- **Supersedes:** None
- **Superseded by:** None

## Context

The staging Jenkins controller has zero executors and no ECR push authority. The active publishing job still runs on Windows. The staging VPC has public subnets with internet routes but no automatic public IPv4 assignment; its private subnets have no outbound route. The Free Plan uses finite credits, so an always-on second EC2 instance must be an explicit opt-in.

## Decision

Define a separate, default-off `t3.small` Ubuntu 24.04 amd64 agent module in the staging Terraform root. Pin a Canonical AMI, encrypt a 30 GiB gp3 root disk, require IMDSv2, use T3 `standard` CPU credits, and permit SSM management. Explicitly assign a public IPv4 address for outbound access, but allow **only private TCP 22 from the controller security group** into the agent. Allow matching TCP 22 egress from the controller **only to the agent security group**. Keep controller port 8080 and public SSH closed. No EC2 SSH key pair is assigned at launch. The agent's role grants only SSM access; ECR push permission and Jenkins registration are out of scope for this definition.

The future connection uses Jenkins' SSH agent launcher from the controller to the agent's private address. Configure `sshd` and a restricted account through Session Manager, store the private key in scoped Jenkins Credentials, and verify the agent host key before connection. A Linux-compatible, capacity-tested pipeline and narrowly scoped ECR role must precede migration. Keep the Windows job as the publisher until equivalent tests and all eight immutable pushes are verified.

## Alternatives considered

- Run builds on the controller: rejected because controller isolation and its 2 GiB RAM are unsuitable for untrusted/heavy builds.
- Deploy the agent alongside the initial controller: deferred until Free Plan credits, a private connection design, and an opt-in Terraform plan were reviewed. The later staging apply created only the agent resources and a scoped controller egress rule.
- Put the agent in a private subnet now: rejected because this VPC has no NAT or required private endpoints; adding them would create a separate cost/network decision.
- Open SSH or the Jenkins UI publicly: rejected; private security-group references restrict the SSH path while SSM handles administration.
- Use outbound WebSocket on controller port 8080: replaced by the requested controller-initiated private SSH connection; controller inbound remains closed.

## Consequences and verification

The default-off source setting does not create an agent in another environment. Staging explicitly opted in and now has a second EC2 instance, EBS volume, public IPv4 usage, private agent SSH ingress, and a scoped controller egress rule. Stopping compute does not remove EBS or other continuing usage. `t3.small` is a learning-lab cap, **not** evidence that the complete pipeline fits. The reviewed staging plan added 6 resources, changed the existing controller security group in place, and destroyed none. Benchmark memory, disk, CPU credits, and job duration before migration. Disable the agent only after preserving any needed workspace evidence and reviewing the destruction plan.

## Open questions

- **CI owner:** approve restricted SSH account/key provisioning, host-key verification, Linux tool installation, Jenkins node registration, and pipeline portability.
- **Infrastructure owner:** verify remaining Free Plan credits, public IPv4/EBS usage, and whether `t3.small` can run a bounded test; select a larger reviewed design if it cannot.
- **Security owner:** define the agent's repository-scoped ECR push policy before publishing moves from Windows.
