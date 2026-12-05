# Jenkins single-host staging lab

**Owner:** Infrastructure/DevOps. **Scope:** Educational staging Jenkins; not a production controller/agent isolation design. **Date:** 2026-12-05.

## Current setup and access

The existing controller EC2 `i-0b660ed277ae362a1` was resized in place to `m7i-flex.large` in `ap-south-1a`. Its Jenkins home and encrypted gp3 root volume were preserved. It has no inbound security-group rules; use AWS Session Manager for shell access. Jenkins binds only to `127.0.0.1:18088`; this reserves host port 8080 for the GraphQL container during browser tests. The controller's built-in executor count is zero. Jenkins node `matchmate-local-agent` launches one executor as Unix user `jenkins-agent` over SSH to `127.0.0.1`, remote directory `/home/jenkins-agent/agent`, using a verified pinned host key. `sshd` binds only to loopback; the local account has password login and forwarding disabled. The node has Go, Bun, Node, Docker Compose, and Chromium libraries. The temporary credential-provisioning script was removed after Jenkins stored the local SSH credential.

Open a new PowerShell terminal and keep this SSM tunnel running while using the UI:

```powershell
aws ssm start-session `
  --target i-0b660ed277ae362a1 `
  --document-name AWS-StartPortForwardingSession `
  --parameters "portNumber=18088,localPortNumber=18088" `
  --region ap-south-1 `
  --profile matchmate-terraform-staging
```

Browse to `http://localhost:18088`. If an older local tunnel already holds 18088, close it first or choose a different `localPortNumber`. The systemd drop-in is `/etc/systemd/system/jenkins.service.d/matchmate-single-host.conf`; after editing, run `sudo systemctl daemon-reload` and `sudo systemctl restart jenkins`. Verify `ss -ltn` shows Jenkins on loopback 18088 and no Jenkins listener on 8080. The `ssh.socket` unit must remain disabled; `ssh.service` binds only to loopback 22.

The root `Jenkinsfile` and Windows job still own trusted `main` ECR publication. `Jenkinsfile.linux` is validation only. Its Linux job `matchmate-linux-validation` follows `gehan` and targets `matchmate-local-agent`. The former remote node and its scoped Jenkins credential were removed after the local build passed; the local credential remains. No ECR role or key is placed on the single-host EC2. Use `gehan` for development and reviewed changes; merge validated changes into `main` for the production branch. A merge to `main` is not itself an application deployment.

## Backup, migration, and verification

Before resize, the controller was stopped and encrypted snapshot `snap-07ed61afba912a599` completed. Terraform was replanned after restarting the instance because the stopped-instance public-IP state produced an unsafe replacement plan. The applied running-instance plan changed only the controller size: **0 added, 1 changed, 0 destroyed**. Build #6 found the Jenkins/GraphQL port 8080 conflict, so the Jenkins UI moved to loopback 18088. Build #7 found an absent `bunx` launcher, so the pipeline now uses `bun x`. Build #8 then passed 28 frontend tests, eight Go suites, and the Event Playwright journey. The Compose project left zero containers and zero volumes; the root filesystem was 38% used after the build. After a controller restart, Jenkins returned HTTP 200 on loopback 18088 and the local agent log again reported online. Continue checking disk, memory, and CPU behavior as the pipeline changes.

The controller post-migration snapshot is `snap-009f6d68d72608e7e` and the old agent rollback snapshot is `snap-02e5971f7f2395f57`; both were initiated while their instances were stopped and confirmed **completed and encrypted**. The reviewed old-agent retirement plan was **0 adds, 1 controller SG in-place update, 6 destroys**, limited to the old agent instance, IAM/SG resources, and private SSH rule. The agent instance and IAM resources were destroyed. Terraform waited on its security group because the controller still referenced it; the exact egress rule `sgr-0b24370134852c350` was revoked, allowing SG destruction. The saved-plan apply then reported `InvalidPermission.NotFound` when it tried to revoke that already-removed rule. A fresh, full `terraform plan -detailed-exitcode` returned **No changes** and exit code 0. AWS shows only the `m7i-flex.large` controller in the MatchMate EC2 set, no inbound SG rules, and egress only on 80/443. The old Jenkins node and old credential were removed; after restart, the local node reported online and the UI returned HTTP 200. The source `enable_jenkins_agent` default and ignored staging input are both false.

## Security and recovery

The local agent's Docker group can access the host as root, including Jenkins files; treat this as one trust domain. Run only reviewed repository code, keep untrusted pull requests away from this node, and do not add production credentials. Keep Jenkins access through SSM; do not open SSH or port 8080 publicly. A single host failure stops both controller and agent. The pre- and post-migration snapshots are rollback points, not an automated backup policy. A recurring protected backup with retention and a replacement-instance restore drill remain required before production use.

If local validation fails before removing the old agent, point the Linux validation job back to the verified remote node and investigate. To restore the old controller, stop the affected instance, restore the protected snapshot to an encrypted volume/instance under a reviewed recovery plan, and verify the Jenkins master key and application startup. Never destroy the whole staging Terraform root to change Jenkins topology.
