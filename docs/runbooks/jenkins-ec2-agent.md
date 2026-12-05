# Staging Jenkins agent — Terraform definition and opt-in checks

**Historical separate-agent record.** The current validation node runs on the controller host; see [jenkins-single-host.md](jenkins-single-host.md). The separate `t3.small` instance was a migration stage and this page retains its original setup and build evidence for rollback/reference. Do not follow its opt-in steps as current topology instructions.

**Owner:** Infrastructure/DevOps. **Status:** Deployed, connected, and Linux validation verified; ECR migration pending. **Last reviewed:** 2026-12-05.

## Current state

The existing EC2 Jenkins controller has zero executors. The Windows Jenkins job still builds/tests and publishes staging images. The staging root enables its default-off agent module through ignored `terraform.tfvars`. Terraform applied agent `i-0d71758da9a5fa5bf` (private IPv4 `10.40.0.126`) on 2026-12-05 with 6 additions, 1 in-place controller security-group change, and no destruction. AWS reported an active Free Plan and about USD 131.90 remaining credits before apply; recheck the current balance before extended runs.

The controller initiated SSH to the agent's private address. The agent ED25519 host-key fingerprint obtained through SSM matched the controller's independent SSH scan before adding it to Jenkins' `known_hosts`; SSH with strict host-key checking returned `AGENT_SSH_OK`. The restricted `jenkins` account has no password login, TTY, port forwarding, or X11 forwarding. Its private key stays on the controller and is stored in Jenkins Credentials under `matchmate-linux-agent-ssh`; neither the key nor a public SSH port is in Git or Terraform state. Jenkins registered permanent node `matchmate-linux-agent` with **1 executor**, label `linux-amd64-docker`, and remote directory `/home/jenkins/agent`; the SSH node log reported **"Agent successfully connected and online"**. The controller's built-in executor count remains zero.

The agent has Java 21, Docker/Compose, Go 1.26.0, Bun 1.3.14, and Node.js 24.21.0. The Node archive was checked against Node's official `SHASUMS256.txt`; Vitest failed with `z.object` undefined without Node, and the isolated registration test passed once Node was installed. Docker group membership gives the agent process root-equivalent host access; run only reviewed, trusted pipeline code. `Jenkinsfile.linux` is a separate validation-only pipeline with no ECR credential or publishing stage. Jenkins job `matchmate-linux-validation` loads it from `dev/malshan`.

The first full Compose attempt ran many Go image builds concurrently and pushed load well above the `t3.small`'s 2 CPUs. The Linux pipeline sets `COMPOSE_PARALLEL_LIMIT=2` and limits the Event browser stack to `docker compose up --build -d graphql-api`, which starts the gateway's declared API/database dependencies without unrelated background workers. Full-stack builds #3 and #4 passed frontend and Go checks, but the browser login failed when the gateway's 10-second Account request timed out under the full stack. Build #3 also reached publication review before its original 60-second overall test limit. The Event journey now allows four minutes overall while keeping per-action assertions bounded; the pipeline checks Account readiness before browser startup. These changes do not relax the application gateway timeout.

**Verified result:** Linux validation build #5 on 2026-12-05 finished `SUCCESS` in 103 seconds. Frontend checks passed 9 files/28 tests; all eight Go service suites passed; the Event Playwright journey passed in 12.5 seconds. The job ran `docker compose down --volumes --remove-orphans`; a separate post-run check found zero `matchmate-ci` containers and zero `matchmate-ci` volumes. After cleanup, the 29 GiB filesystem had about 14 GiB available and memory had about 1.3 GiB available with 189 MiB swap in use. Build #5 used cached image layers; the first uncached full-stack build took much longer, so continue monitoring CPU credits and duration. The Windows job remains the active ECR publisher until a separate scoped role and trusted Linux publish stage are verified.

## Jenkins configuration and verification

In **Manage Jenkins → Nodes**, `matchmate-linux-agent` is a permanent node with one executor, label `linux-amd64-docker`, remote directory `/home/jenkins/agent`, and **Launch agents via SSH** to private address `10.40.0.126`. Its credential ID is `matchmate-linux-agent-ssh` (private key in Jenkins Credentials); host-key verification uses the controller's pinned `known_hosts`. Check that the node reports **online** before running jobs. If the instance is replaced, verify the new host-key fingerprint through SSM before updating `known_hosts`; never accept an unknown key blindly.

The separate Pipeline job `matchmate-linux-validation` loads `Jenkinsfile.linux` from the repository's `dev/malshan` branch. Use **Build Now** and inspect **Console Output** and archived Playwright artifacts. A successful run must pass the frontend, Go, and Event browser stages and the `post` cleanup. Check the agent for leftover `matchmate-ci` containers and volumes after failure as well as success. The root `Jenkinsfile` is still the Windows publishing job; do not point the Linux validation job at it.

## Before enabling

1. In AWS Billing, verify the current Free Plan credit balance and expiration. Budget for **two** instances when controller and agent are running, two encrypted EBS volumes, public IPv4 addresses, snapshots, and traffic. [AWS Free Tier EC2 guidance](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-free-tier-usage.html) lists eligible instance and volume types; it does not guarantee this design costs nothing.
2. Check the chosen Ubuntu 24.04 amd64 AMI in `ap-south-1` is Canonical-owned, EBS-backed, and eligible for the account. Pin its ID in ignored `infrastructure/terraform/environments/staging/terraform.tfvars` as `jenkins_agent_ami_id`. Set `enable_jenkins_agent = true` only alongside `enable_jenkins_controller = true`.
3. Use a non-root, scoped AWS profile. Do not place AWS keys, Jenkins secrets, or the SSH private key in Terraform variables, state, user data, logs, or Git.
4. Run formatting and validation, then save and inspect a plan. The intended changes are the agent IAM role/profile/SSM attachment, its security group and EC2 instance, private TCP 22 ingress **from the controller security group**, and controller TCP 22 egress **to the agent security group**. **Do not apply** if Terraform proposes replacement of the controller, VPC, registry, or state backend, or public SSH/8080 ingress.

   ```powershell
   $env:AWS_PROFILE = "matchmate-terraform-staging"
   terraform fmt -check -recursive infrastructure/terraform
   terraform -chdir=infrastructure/terraform/environments/staging init
   terraform -chdir=infrastructure/terraform/environments/staging validate
   terraform -chdir=infrastructure/terraform/environments/staging plan -out=agent.tfplan
   terraform -chdir=infrastructure/terraform/environments/staging show agent.tfplan
   ```

5. The initial opt-in plan was applied on 2026-12-05. Future applies still require a reviewed plan and current credits. A running `t3.small` has 2 GiB RAM; measure memory, disk, CPU credits, and duration during the Linux validation build.

## After a future apply

Recheck the agent's SSM status, encryption, IMDSv2, SSM-only role, and that its **only** ingress is TCP 22 from the controller security group. Confirm controller egress TCP 22 targets only the agent security group; neither group should expose SSH or port 8080 publicly. The agent has a public IPv4 address for outbound internet but SSH must use its **private** IPv4 address. Use Session Manager for administration. Reverify strict host-key checking and the Jenkins node's online status after reboot or AMI replacement. Run the separate `Jenkinsfile.linux` job from `dev/malshan`, retain test/Playwright evidence, and check Compose volume cleanup. Add narrowly scoped ECR push permissions only with the later pipeline migration and verify a complete main build before retiring the Windows job.

Stop the agent when idle to conserve compute credits. Its EBS volume persists. For rollback, preserve any needed evidence, set `enable_jenkins_agent = false`, review a plan containing **only agent and private SSH ingress/controller egress removal**, then apply. Never destroy the staging root to remove the agent.
