# Staging Jenkins controller on EC2 — Phase 1

**Owner:** Infrastructure/DevOps. **Status:** Terraform prepared, not applied. **Last reviewed:** 2026-12-05.

## Scope and access

This runbook creates one opt-in EC2 **controller** in the existing staging VPC. It does not provision a build agent or move the Windows Jenkins job. A running instance, EBS volume, and public IPv4 address can consume Free Plan credits. Use an authorized **non-root** AWS identity with Terraform backend and EC2/IAM permissions. Keep AWS credentials and the selected AMI ID in an ignored `terraform.tfvars`, not in Git. See [ADR-0011](../adr/0011-staging-jenkins-controller.md).

## Before enabling

1. In AWS Billing, confirm the account plan, remaining credits, expiration date, and existing budget alert. Price one `t3.small`, 30 GiB gp3 EBS, and public IPv4 in `ap-south-1`. A budget alert does not stop usage. Record the estimate in the review; do not assume the instance is indefinitely free.
2. Confirm the CLI identity is a scoped IAM user or role, **not root**:

   ```powershell
   aws login --profile matchmate-staging
   aws sts get-caller-identity --profile matchmate-staging
   ```

   Stop if the returned ARN ends in `:root`. Request a least-privilege infrastructure role before planning or applying. The Jenkins controller's own instance role is separate and has only SSM permissions.
3. Select an official Ubuntu Server 24.04 LTS **amd64** EBS AMI in `ap-south-1`. One source is Canonical's public SSM parameter. Check its owner, architecture, root device, and current Free Plan eligibility in the EC2 console; pin the resulting `ami-...` ID:

   ```powershell
   aws ssm get-parameter --name /aws/service/canonical/ubuntu/server/noble/stable/current/amd64/hvm/ebs-gp3/ami-id --region ap-south-1 --query Parameter.Value --output text --profile matchmate-staging
   ```

4. Copy `infrastructure/terraform/environments/staging/terraform.tfvars.example` to ignored `terraform.tfvars`; set `enable_jenkins_controller = true` and `jenkins_controller_ami_id = "ami-..."`. Keep `aws_region = "ap-south-1"`. The module stays disabled otherwise.

## Plan and deploy

From the repository root in PowerShell:

```powershell
$env:AWS_PROFILE = "matchmate-staging"
terraform fmt -check -recursive infrastructure/terraform
terraform -chdir=infrastructure/terraform/environments/staging init
terraform -chdir=infrastructure/terraform/environments/staging validate
terraform -chdir=infrastructure/terraform/environments/staging plan
```

Review that the plan adds **one** EC2 instance, one security group, one IAM role/profile and SSM attachment, without changes to existing VPC, ECR, or registry scanning resources. Check its AMI, region, `t3.small`, public subnet/IP, IMDSv2, encryption, no ingress, and 80/443 egress. Obtain cost approval as the final step. Then apply the reviewed configuration:

```powershell
terraform -chdir=infrastructure/terraform/environments/staging apply
terraform -chdir=infrastructure/terraform/environments/staging output jenkins_controller_instance_id
```

Do not run `terraform destroy` against this shared staging root.

## Connect and install Jenkins

In the AWS EC2 console, select the instance, wait for status checks, then choose **Connect → Session Manager**. If it cannot connect, check the instance profile/SSM policy, SSM agent, public IP, public route, and HTTPS egress. Do not add SSH or port 8080 ingress as a shortcut.

In the Ubuntu Session Manager shell, install Jenkins LTS and Java 21 using the current [Jenkins Linux instructions](https://www.jenkins.io/doc/book/installing/linux/):

```bash
sudo apt update
sudo apt install -y fontconfig openjdk-21-jre wget
sudo wget -O /etc/apt/keyrings/jenkins-keyring.asc https://pkg.jenkins.io/debian-stable/jenkins.io-2026.key
echo "deb [signed-by=/etc/apt/keyrings/jenkins-keyring.asc] https://pkg.jenkins.io/debian-stable binary/" | sudo tee /etc/apt/sources.list.d/jenkins.list > /dev/null
sudo apt update
sudo apt install -y jenkins
sudo systemctl enable --now jenkins
sudo systemctl status jenkins
```

If the service fails, run `sudo journalctl -u jenkins --no-pager -n 100`. Jenkins listens on port 8080 inside the instance. On Windows, install the official Session Manager plugin if `session-manager-plugin --version` fails. In a **separate PowerShell window**, run:

```powershell
aws ssm start-session `
  --target i-YOUR_INSTANCE_ID `
  --document-name AWS-StartPortForwardingSession `
  --parameters "portNumber=8080,localPortNumber=18088" `
  --region ap-south-1 `
  --profile matchmate-staging
```

Keep that session open and browse to `http://localhost:18088`. In the instance shell, read the one-time setup password with `sudo cat /var/lib/jenkins/secrets/initialAdminPassword`; enter it only in the Jenkins setup UI. Install suggested plugins, create the administrator account, and deny anonymous access. Do not put this password in a ticket, log, repository, or chat.

## Verify, operate, and recover

- Confirm `systemctl status jenkins` is active, UI works only through the tunnel, security group has no inbound rules, the EC2 role has no ECR/administrator policy, and EBS is encrypted.
- Review Billing usage and credit balance after the first day. Stop the instance when not learning, remembering EBS usage continues. A stopped controller cannot accept webhooks or run jobs.
- Before storing real Jenkins credentials or moving jobs, establish encrypted backups of Jenkins home and a **separately protected** controller key; test a restore. Backups and agent migration are a later phase.
- If the instance must be replaced, preserve and verify the backup before any Terraform apply that destroys it. If it must be removed, set `enable_jenkins_controller = false`, review the plan for only controller removals, then apply. Never destroy the entire staging root.

The current Jenkinsfile remains Windows-specific and must not be assigned to this Linux controller. A separate reviewed change will add an agent, port scripts, replace IAM-user checks with the scoped agent role, and prove the eight-image ECR build before the local job is retired.
