# ADR-0012: Optional separate Jenkins build agent for the staging lab

- **Status:** Superseded for the deployed lab topology by ADR-0013; separate agent module remains optional
- **Date:** 2026-12-05
- **Owners:** Infrastructure/DevOps and CI
- **Related change:** Phase 2 cloud Jenkins agent definition
- **Supersedes:** None
- **Superseded by:** ADR-0013

## Context

The staging Jenkins controller has zero executors and no ECR push authority. The active publishing job still runs on Windows. The staging VPC has public subnets with internet routes but no automatic public IPv4 assignment; its private subnets have no outbound route. The Free Plan uses finite credits, so an always-on second EC2 instance must be an explicit opt-in.

## Decision

Define a separate, default-off `t3.small` Ubuntu 24.04 amd64 agent module in the staging Terraform root. Pin a Canonical AMI, encrypt a 30 GiB gp3 root disk, require IMDSv2, use T3 `standard` CPU credits, and permit SSM management. Explicitly assign a public IPv4 address for outbound access, but allow **only private TCP 22 from the controller security group** into the agent. Allow matching TCP 22 egress from the controller **only to the agent security group**. Keep controller port 8080 and public SSH closed. No EC2 SSH key pair is assigned at launch. The agent's role grants only SSM access; ECR push permission and Jenkins registration are out of scope for this definition.

Jenkins' SSH agent launcher connects from the controller to the agent's private address. `sshd` and a restricted account were configured through Session Manager, the private key was stored in scoped Jenkins Credentials, and the agent host key was verified before connection. The separate Linux validation pipeline passed on the agent. A narrowly scoped ECR role and trusted publishing stage must precede publishing migration. Keep the Windows job as the publisher until all eight immutable pushes are verified on Linux.

## Alternatives considered

- Run builds on the controller: rejected because controller isolation and its 2 GiB RAM are unsuitable for untrusted/heavy builds.
- Deploy the agent alongside the initial controller: deferred until Free Plan credits, a private connection design, and an opt-in Terraform plan were reviewed. The later staging apply created only the agent resources and a scoped controller egress rule.
- Put the agent in a private subnet now: rejected because this VPC has no NAT or required private endpoints; adding them would create a separate cost/network decision.
- Open SSH or the Jenkins UI publicly: rejected; private security-group references restrict the SSH path while SSM handles administration.
- Use outbound WebSocket on controller port 8080: replaced by the requested controller-initiated private SSH connection; controller inbound remains closed.

## Consequences and verification

The default-off source setting does not create an agent in another environment. Staging explicitly opted in and now has a second EC2 instance, EBS volume, public IPv4 usage, private agent SSH ingress, and a scoped controller egress rule. Stopping compute does not remove EBS or other continuing usage. The reviewed staging plan added 6 resources, changed the existing controller security group in place, and destroyed none. Validation build #5 succeeded in 103 seconds on the `t3.small`; the first uncached full-stack build was much slower and its browser login exceeded the gateway timeout under load. The proven Event job runs the gateway dependency graph only; this is evidence for that validation workload, not the later ECR publisher. Continue measuring CPU credits and disk before migration. Disable the agent only after preserving any needed workspace evidence and reviewing the destruction plan.

## Open questions

- **CI owner:** define the Linux image-publishing stage and its complete verification before retiring the Windows publisher.
- **Infrastructure owner:** monitor remaining Free Plan credits, public IPv4/EBS usage, CPU credits, and resource fit of future publishing builds.
- **Security owner:** define the agent's repository-scoped ECR push policy before publishing moves from Windows.
