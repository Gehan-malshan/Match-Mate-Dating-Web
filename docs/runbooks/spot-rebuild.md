# Spot staging rebuild

For the current architecture, delivery flow and monitoring scope in one place, see the [deployment walkthrough](../deployment/README.md). Earlier inventories in phase runbooks describe their original verification date.

The owner requested a non-HA AWS rebuild with Spot EC2. See ADR-0020. The selected deployment is running. Earlier rollout records are historical. ADR-0021 changes the planned signup/admin sign-in: username signup needs Account migration 3 and image promotion before opening the registration gate; admin MFA is not required. Provider activation and other production gates remain separate.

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
9. Complete missing Argo CD registrations and public ingress. Keep public registration closed until Account migration 3, the Account/gateway image promotion, and a private username signup/login smoke test complete. SMTP and PayHere remain separate deferred capabilities.
10. Verify each service and background worker, browser sessions, role/object authorization, notifications, bookings, payment callbacks and live matching. Add operational monitoring and test backup/restore and Spot interruption recovery before declaring completion.

## Tests and rollback

Protected-main application changes queue Jenkins through the OIDC/SSM GitHub workflow. Terraform owns the narrowly trusted role and the nonsecret instance-ID parameter, avoiding stale EC2 IDs and public inbound Jenkins access. The publisher tests the release, publishes nine ECR images and uploads the frontend to the private web bucket. GitOps image promotion remains a reviewed manifest change. The workflow's success proves the command was accepted, while the Jenkins job result and artifact set prove the release checks.

The repository uses immutable GitHub OIDC subjects. Read actions/oidc/customization/sub with gh api before configuring trust. The exact subject includes the numeric owner and repository IDs and the main ref. A name-only subject produced AccessDenied during the first trigger attempt. Preserve the exact branch restriction when correcting trust; never widen it to a wildcard.

Monitoring uses the pinned kube-prometheus-stack chart with local-only dashboard access, bounded retention and persistent EBS. Bootstrap its admin secret before the first manual Argo sync. No SMTP alerts are configured. Kubernetes metrics do not imply complete application traces or business metrics.

When initiating a manual Application operation directly with kubectl, include syncOptions in operation.sync as well as the Application policy. Monitoring requires CreateNamespace=true and ServerSideApply=true in that operation. Omitting them caused client-side CRD annotation-size failures on the first attempt. After all CRDs are Established, restart only the monitoring operator pod if its initial discovery ran before those CRDs existed. Do not delete CRDs or monitoring data to retry.

Cloud Jenkins release 5 passed the disposable PostgreSQL first-admin concurrency/privacy test, eight service test suites, frontend tests, event browser journeys, nine immutable ECR publications and private S3 frontend publication. All nine Basic image scans completed with no reported findings. The release tag is sha-0ac06c3cc3ed-ec2-b5. Only Account changed digest from release 4; other image contents were unchanged. The public website is https://dnv6vo8dv7ehr.cloudfront.net and its same-origin /graphql route returned an empty event catalogue from the fresh database. Empty events are expected until an administrator publishes one.

After private owner bootstrap, retrieve the initial password and totpSecret from matchmate/staging/account/bootstrap-admin through the AWS Secrets Manager console. Add the seed to your authenticator as a time-based MatchMate entry. Run infrastructure/scripts/confirm-owner-mfa.ps1 from your authenticated workspace and enter the current code at its hidden prompt. Wait for the next code before logging in at /login. This helper confirms the existing enrollment; do not run enroll again. The MFA proof must come from the owner's device.

The owner excluded online Payment and verification email from this rollout. Payment and the SMTP-dependent Notification application are not synced. Set GRAPHQL_REGISTRATION_ENABLED=false, GRAPHQL_EMAIL_DELIVERY_ENABLED=false, and GRAPHQL_ONLINE_PAYMENTS_ENABLED=false. Keep Account verification and MFA enabled. No development seed jobs run in AWS. Configure venue events only for this release.

The 2026-12-21 registration/checkout pause was merged to `main` after frontend, gateway, source-policy, Notification and Event browser checks passed. Jenkins published the frontend and an immutable gateway image. The frontend now shows future-release messages before registration or online checkout. The gateway image promotion is a separate reviewed manifest update: compare its ECR digest and scan status, sync only the GraphQL child Application, and verify the deployed digest, readiness, closed GraphQL email-link operations, existing registration/online-payment gates, and an allowed public query. Roll back by restoring the prior pinned gateway digest and syncing the child; keep the registration/payment gates closed. This rollout changes no database schema.

After the Account image with the bootstrap command is healthy, invoke infrastructure/scripts/bootstrap-owner.ps1 with the actual owner's Email, Nickname and DateOfBirth parameters. The date must be YYYY-MM-DD. It stores a generated password and authenticator setup in matchmate/staging/account/bootstrap-admin in Secrets Manager, creates a private pending administrator profile and removes its temporary Job and input Secret. It grants no member role and invents no consent. Repeating the same credentials is safe; conflicting credentials are refused. Retrieve setup privately through the AWS console, enroll an authenticator, then confirm through the Account MFA operator tool. Never print credentials or TOTP setup in SSM logs. Authenticator confirmation is a human release gate.

Wait for the database bootstrap and its temporary security-group cleanup to finish before making a Terraform plan. Planning during that temporary access window can capture an egress rule that cleanup later removes and invalidate the saved plan. If that occurs, inspect the live rules and use a fresh full plan. Do not weaken the security group or ignore all egress changes.

The operator's external IP-check service and AWS API requests used different egress IPs. The EKS API allowlist includes only the verified operator /32 addresses. Never broaden it to the internet to recover access.

Run terraform test from infrastructure/terraform/environments/staging. Mock-provider tests verify one NAT gateway, both private egress routes, one desired Spot node, single-zone worker placement and two-subnet control-plane placement. Also run Terraform formatting/validation, database-bootstrap Go checks and Kubernetes source checks. Local checks do not establish live deployment health.

Revert application digests only with compatible schemas. Never reuse a historical saved Terraform plan. Jenkins stop interruptions retain its disk, and retained EBS remains after termination. RDS deletion protection and final-snapshot requirements remain enabled. Review retained data, EKS, NAT, IPv4, log and secret resources during teardown. Disk and database persistence provide no high availability. Budget alerts do not stop usage.

## Verified deployment and access

Verified on 2026-12-21. All ten registered Argo CD applications were Synced and Healthy. APIs and background workers for Account, Moderation, Event, Booking and Matchmaking, plus GraphQL, passed Kubernetes startup/readiness checks. RabbitMQ, Grafana, Prometheus and Alertmanager are running. No Payment or Notification application is registered.

| Area | Current configuration and evidence |
|---|---|
| Compute | Two Spot m7i-flex.large instances, one for Jenkins/controller-agent and one private EKS worker. No second build-agent instance or standby worker. |
| Network | One NAT, private worker/RDS, internal ALB, CloudFront VPC origin. Worker NodePort is reachable only from the ALB security group. |
| Database | Fresh private Single-AZ PostgreSQL 17, seven isolated service databases and separate app/migration identities. Initial migrations and CONNECT denial were verified. |
| Release | GitHub main OIDC/SSM trigger succeeded. EC2 Jenkins build 5 succeeded and published nine immutable ECR images plus frontend assets. |
| GitOps | Reviewed main revisions, pinned digests and scoped projects. Services and monitoring require an explicit sync; root/bootstrap/broker self-heal without automatic pruning. |
| Public website | https://dnv6vo8dv7ehr.cloudfront.net. Real Chromium checked landing, event list, login and unauthenticated admin redirect, with no page errors. |
| Public API | Event catalogue returned an empty list from the fresh database. Registration returned REGISTRATION_UNAVAILABLE. Administrator login without MFA returned MFA_REQUIRED without a token or cookie. |
| Monitoring | Grafana health returned database=ok. All 13 discovered Prometheus targets were up at verification. This is infrastructure monitoring, not proof of complete application instrumentation. |
| Administrator | Private owner profile created. A second bootstrap completed idempotently. No temporary bootstrap Jobs or Secrets remained. ADR-0021 removes the authenticator requirement; the existing password remains operator-held. |

Use the existing authenticated AWS profile. Refresh kubeconfig if needed.

```powershell
aws eks update-kubeconfig --name matchmate-staging --region ap-south-1 --profile matchmate-terraform-staging --alias matchmate-staging
kubectl get applications -n argocd
kubectl get pods -A
kubectl top nodes
```

Jenkins has no public listener. Read the current host ID from its nonsecret parameter, then keep this tunnel terminal open.

```powershell
$jenkinsId = aws ssm get-parameter --name /matchmate/staging/jenkins/instance-id --region ap-south-1 --profile matchmate-terraform-staging --query Parameter.Value --output text
aws ssm start-session --target $jenkinsId --document-name AWS-StartPortForwardingSession --parameters 'portNumber=18088,localPortNumber=18088' --region ap-south-1 --profile matchmate-terraform-staging
```

Open http://localhost:18088. The private bootstrap password remains on the controller at /var/lib/jenkins/bootstrap-admin-password. Retrieve it only through your own private operator session, never a shared SSM Run Command log.

For Argo CD, use a separate terminal.

```powershell
kubectl port-forward -n argocd service/argocd-server 18443:443 --address 127.0.0.1
```

Open https://localhost:18443. Its bootstrap certificate is self-signed. Retrieve the initial administrator credential privately from the argocd-initial-admin-secret Kubernetes Secret, then change the bootstrap password. Do not paste it into chat or documentation.

For Grafana, use a separate terminal.

```powershell
kubectl port-forward -n matchmate-observability service/matchmate-staging-observability-grafana 13000:80 --address 127.0.0.1
```

Open http://localhost:13000. Its administrator credential is in AWS Secrets Manager under matchmate/staging/observability/admin. Stop each local tunnel with Ctrl+C when finished.

## Remaining gates and recovery limits

The environment is a working, owner-selected staging deployment. It is not a completed production-readiness certification. ADR-0021 removes administrator MFA and introduces username signup without email verification. Migration/image promotion and public smoke verification have enabled signup on CloudFront and Vercel. The owner chose no password recovery for username-only accounts in this initial release; support must not perform an unaudited credential reset. PayHere, Google signup, and email verification are out of the current venue-payment launch scope.

A real venue booking/collection/check-in, image publication, moderation, matching and in-app notification journey must be repeated against this fresh environment once the relevant owner gates are open. Public member registration/login has been smoke-tested through the Vercel origin; that check does not prove the longer journey. Local/cloud CI evidence is not a substitute for the staged release exercise. Do not invent member accounts or public events to make the site look populated.

Retained EBS and RDS automatic backups do not prove restore success. Repeat isolated restore and Spot-interruption drills for the new environment, approve exact cross-service deletion/retention and backup re-deletion procedures, establish Jenkins/broker backup scheduling, add external alert delivery, and complete application metrics/tracing and edge-abuse controls before claiming production readiness. High availability is not a requirement for this owner-selected launch, but tested recovery and clear outage expectations remain necessary. Historical restore evidence refers to the retired environment.
