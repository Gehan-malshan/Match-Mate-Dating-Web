# ADR-0013: Single-host Jenkins learning lab

- **Status:** Accepted
- **Date:** 2026-12-05
- **Owners:** Infrastructure/DevOps and CI
- **Related change:** Migrate the staging Jenkins lab from two EC2 instances to one
- **Supersedes:** ADR-0012 for the deployed lab topology; the optional agent module remains available
- **Superseded by:** None

## Context and decision drivers

The staging lab initially used a `t3.small` Jenkins controller and a separate `t3.small` Linux agent. The controller had zero built-in executors. Linux validation build #5 passed on the separate agent, but a first full-stack build strained its 2 GiB memory and two burstable vCPUs. The user chose one Free Plan eligible `m7i-flex.large` for the educational lab to reduce the number of running instances and provide 8 GiB RAM. AWS credits remain finite; this choice is not a production availability design.

## Decision

Resize the existing controller **in place** to `m7i-flex.large`, retaining its encrypted root volume, Jenkins home, instance ID, SSM-only instance role, and no-inbound security group. Keep Jenkins' built-in executors at zero. Run one separate `jenkins-agent` Unix account on the same host, launched by Jenkins over verified SSH to `127.0.0.1`, with one executor and label `linux-amd64-docker`. Bind `sshd` only to loopback. Bind the Jenkins UI only to loopback port 18088, leaving port 8080 for the GraphQL test container. The agent needs Docker group membership for the current Compose browser test. The Linux validation job selects the named local node. After it passes, disable the separate agent EC2 module through a reviewed Terraform plan. The existing Windows job remains the ECR publisher; no ECR push role is added to this EC2 instance.

## Options and consequences

Keeping two EC2 instances preserves a clearer controller/agent trust boundary and independent resource limits but uses two running instances, volumes, and public IPv4 addresses. A single EC2 instance is simpler and gives the test stack more memory, but the controller and builds now share two vCPUs, a disk, a failure domain, and host privileges. **Docker group membership is effectively root access on this host**, so the Unix account and loopback SSH are operational separation, not a security boundary. Run only trusted, reviewed pipeline code. Do not use this lab topology to execute untrusted pull requests or hold production deployment secrets. A separate agent or managed ephemeral build service remains the production direction.

## Migration and rollback

Take a stopped-instance encrypted snapshot before resizing; verify that Terraform proposes an in-place EC2 type change with zero destroys. A stopped instance temporarily reports no public IP and can cause Terraform to propose replacement, so start it and replan before applying. Install Docker, Go, Bun, Node, and Chromium dependencies on the resized host; register and verify the local SSH agent; run Linux validation on that exact node; then remove the separate EC2 agent through a second reviewed plan. The old controller snapshot `snap-07ed61afba912a599` predates the resize and local credential. Keep a post-migration protected backup and test recovery before treating Jenkins as production infrastructure. If the local build fails before old-agent removal, restore the old job label and use the still-running remote agent. After removal, rollback requires re-enabling that Terraform module or restoring the pre-migration snapshot and configuration.

## Verification

Terraform resize applied as **0 added, 1 changed, 0 destroyed**. The controller kept instance `i-0b660ed277ae362a1` and volume `vol-0bad3e4901d2a7b5b`; AWS reports `m7i-flex.large`. The pre- and post-migration encrypted snapshots completed, as did the retired agent's rollback snapshot. `sshd` listens only on `127.0.0.1:22`; the local ED25519 host key matched an independent loopback scan and strict SSH succeeded. Jenkins listens only on loopback 18088. Jenkins reported the local node online after a restart. Linux validation build #8 passed frontend tests, eight Go suites, and the Event browser journey; the Compose project cleaned up. The separate EC2 agent, SG, and IAM resources were removed. An SG dependency required manual removal of the exact controller egress rule, after which the saved-plan apply reported an already-removed rule; a fresh full Terraform plan returned **No changes**. See the [single-host runbook](../runbooks/jenkins-single-host.md) for the detailed recovery and verification record.
