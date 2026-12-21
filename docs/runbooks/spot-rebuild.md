# Spot staging rebuild

The owner requested a non-HA AWS rebuild with Spot EC2. See ADR-0020. Rebuilding is in progress. Earlier rollout records are historical.

## Before and after

Before, compute, remote state, images, database data, secrets and backups were deleted. Network, IAM and RDS support objects survived. Staging source selected two on-demand workers and two NAT gateways.

The replacement selects a persistent Spot Jenkins instance, one managed Spot worker in the first private subnet, one NAT gateway and Single-AZ RDS. EKS still requires control-plane subnets in two zones. The Jenkins root disk is encrypted and retained on termination. RDS and the managed EKS control plane have no Spot option. Spot interruptions cause CI and application downtime.

## Rebuild workflow

1. Verify identity, account plan and resources. Recreate encrypted, versioned S3 state with public access blocked.
2. Import surviving resources with temporary import blocks. These have already restored ownership in the new remote state and were removed from the working configuration afterward. Review a fresh saved plan and reject unexpected deletes or replacements. Discover current IDs before any later recovery.
3. Apply the foundation with EKS disabled. Recreate ECR, Jenkins and RDS. The Free Plan rejected m6a.large. An eligible m7i-flex.large Spot launch succeeded. Never silently switch to on-demand.
4. Install Jenkins software through SSM using infrastructure/scripts/bootstrap-jenkins.sh. Its generated administrator password stays in /var/lib/jenkins/bootstrap-admin-password on the private instance. Never print this in command output or Git. Install configure-jenkins.groovy as a second init hook after the required plugins are installed. Verify zero controller executors, one loopback SSH agent and pinned SSH host-key verification. Only trusted repository code may run on the shared host.
5. Run the database bootstrap script. Instance and security group discovery use Terraform outputs. Create seven databases, fourteen credentials and verify migrations before enabling EKS.
6. Enable EKS and review/apply a fresh plan. Verify Spot capacity, Pod Identity, EBS CSI, DNS, CNI enforcement and secret-provider add-ons.
7. Reinstall Argo CD and initialize RabbitMQ credentials before its automated application sync. Restore a broker disk with matching credentials or initialize clean storage. Initialize runtime secrets and restricted broker users without logging values.
8. Publish nine tested immutable images using the trusted main Jenkins job. Review scans and replace old digests before service syncs.
9. Supply verified SMTP, PayHere Sandbox settings and approved HTTPS origins. Complete missing Argo CD registrations and public ingress. Keep public registration closed until real verification email works.
10. Verify each service and background worker, browser sessions, role/object authorization, notifications, bookings, payment callbacks and live matching. Add operational monitoring and test backup/restore and Spot interruption recovery before declaring completion.

## Tests and rollback

Protected-main application changes queue Jenkins through the OIDC/SSM GitHub workflow. Terraform owns the narrowly trusted role and the nonsecret instance-ID parameter, avoiding stale EC2 IDs and public inbound Jenkins access. The publisher tests the release, publishes nine ECR images and uploads the frontend to the private web bucket. GitOps image promotion remains a reviewed manifest change. The workflow's success proves the command was accepted, while the Jenkins job result and artifact set prove the release checks.

The repository uses immutable GitHub OIDC subjects. Read actions/oidc/customization/sub with gh api before configuring trust. The exact subject includes the numeric owner and repository IDs and the main ref. A name-only subject produced AccessDenied during the first trigger attempt. Preserve the exact branch restriction when correcting trust; never widen it to a wildcard.

Monitoring uses the pinned kube-prometheus-stack chart with local-only dashboard access, bounded retention and persistent EBS. Bootstrap its admin secret before the first manual Argo sync. No SMTP alerts are configured. Kubernetes metrics do not imply complete application traces or business metrics.

When initiating a manual Application operation directly with kubectl, include syncOptions in operation.sync as well as the Application policy. Monitoring requires CreateNamespace=true and ServerSideApply=true in that operation. Omitting them caused client-side CRD annotation-size failures on the first attempt. After all CRDs are Established, restart only the monitoring operator pod if its initial discovery ran before those CRDs existed. Do not delete CRDs or monitoring data to retry.

Cloud Jenkins release 5 passed the disposable PostgreSQL first-admin concurrency/privacy test, eight service test suites, frontend tests, event browser journeys, nine immutable ECR publications and private S3 frontend publication. All nine Basic image scans completed with no reported findings. The release tag is sha-0ac06c3cc3ed-ec2-b5. Only Account changed digest from release 4; other image contents were unchanged. The public website is https://dnv6vo8dv7ehr.cloudfront.net and its same-origin /graphql route returned an empty event catalogue from the fresh database. Empty events are expected until an administrator publishes one.

After private owner bootstrap, retrieve the initial password and totpSecret from matchmate/staging/account/bootstrap-admin through the AWS Secrets Manager console. Add the seed to your authenticator as a time-based MatchMate entry. Run infrastructure/scripts/confirm-owner-mfa.ps1 from your authenticated workspace and enter the current code at its hidden prompt. Wait for the next code before logging in at /login. This helper confirms the existing enrollment; do not run enroll again. The MFA proof must come from the owner's device.

The owner excluded online Payment and verification email from this rollout. Payment and the SMTP-dependent Notification application are not synced. Set GRAPHQL_REGISTRATION_ENABLED=false and GRAPHQL_ONLINE_PAYMENTS_ENABLED=false. Keep Account verification and MFA enabled. No development seed jobs run in AWS. Configure venue events only for this release.

After the Account image with the bootstrap command is healthy, invoke infrastructure/scripts/bootstrap-owner.ps1 with the actual owner's Email, Nickname and DateOfBirth parameters. The date must be YYYY-MM-DD. It stores a generated password and authenticator setup in matchmate/staging/account/bootstrap-admin in Secrets Manager, creates a private pending administrator profile and removes its temporary Job and input Secret. It grants no member role and invents no consent. Repeating the same credentials is safe; conflicting credentials are refused. Retrieve setup privately through the AWS console, enroll an authenticator, then confirm through the Account MFA operator tool. Never print credentials or TOTP setup in SSM logs. Authenticator confirmation is a human release gate.

Wait for the database bootstrap and its temporary security-group cleanup to finish before making a Terraform plan. Planning during that temporary access window can capture an egress rule that cleanup later removes and invalidate the saved plan. If that occurs, inspect the live rules and use a fresh full plan. Do not weaken the security group or ignore all egress changes.

The operator's external IP-check service and AWS API requests used different egress IPs. The EKS API allowlist includes only the verified operator /32 addresses. Never broaden it to the internet to recover access.

Run terraform test from infrastructure/terraform/environments/staging. Mock-provider tests verify one NAT gateway, both private egress routes, one desired Spot node, single-zone worker placement and two-subnet control-plane placement. Also run Terraform formatting/validation, database-bootstrap Go checks and Kubernetes source checks. Local checks do not establish live deployment health.

Revert application digests only with compatible schemas. Never reuse a historical saved Terraform plan. Jenkins stop interruptions retain its disk, and retained EBS remains after termination. RDS deletion protection and final-snapshot requirements remain enabled. Review retained data, EKS, NAT, IPv4, log and secret resources during teardown. Disk and database persistence provide no high availability. Budget alerts do not stop usage.
