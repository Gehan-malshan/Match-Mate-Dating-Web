# Single-worker Spot rebuild

Status: Accepted for staging by the deployment owner on 2026-12-12.

The owner requested a complete AWS rebuild using Spot compute without high availability. The previous compute, data, images and remote state were deleted. Existing network and Jenkins IAM resources must be imported before creating replacements.

Use a persistent Spot Jenkins EC2 request with stop interruption behavior and an encrypted retained root volume. One private EKS managed Spot worker runs in one Availability Zone so its RabbitMQ EBS storage can be remounted after replacement. The Free Plan rejects m6a sizes, so initially use the eligible m7i-flex.large type. Diversifying equivalent instance types requires checking account eligibility first. Keep the EKS control-plane subnet configuration across two zones as AWS requires. Use one NAT gateway, Single-AZ RDS and one replica per workload. Managed EKS and RDS have no Spot purchase option. Do not silently substitute on-demand EC2 if Spot launch fails.

Spot interruption can stop Jenkins builds and the entire application. Persistent disks and database backups protect data but do not guarantee availability. Jenkins requires backups and a tested recovery procedure. Root volume retention also means EC2 termination does not stop storage charges. The operator must explicitly review retained storage during teardown.

Recreate encrypted, versioned S3 state with blocked public access. Import surviving Terraform-owned network, RDS support and IAM objects. Rebuild images and replace all deleted ECR references before workload rollout. Initialize databases and credentials before enabling workload Pod Identity lookups. Registration, SMTP, payment and public ingress remain gated on successful verification with actual configuration.

Rollback uses the previous application digests and compatible schemas. Increasing worker count or restoring redundant NAT is a separate infrastructure plan. The former environment data cannot be recovered without an external backup.

The owner subsequently excluded online Payment and verification email from this rollout. Do not deploy the Payment or SMTP-dependent Notification slice and do not disable account verification or seed development accounts in the public environment. Venue bookings remain the supported payment choice. Public signup stays closed until approved verification delivery exists.

The owner supplied the first administrator's private profile details. A one-time Account-owned operator command creates that administrator under a transaction lock with a private pending profile, a generated password and an unconfirmed encrypted TOTP seed. This is explicit operator verification, with an audit record, rather than evidence of delivered email. Do not fabricate member consent or a member role. Retrying cannot overwrite an existing administrator. The owner must enroll and confirm their authenticator before signing in.

Use an AWS-provided CloudFront HTTPS hostname for the unified frontend and API. S3 serves private frontend objects through origin access control. CloudFront VPC origin connects over HTTP within the private VPC to an internal ALB. Auto Scaling registers replacement workers with the ALB's NodePort target group. Only the ALB security group reaches NodePort 30080. This avoids a custom-domain dependency and keeps refresh cookies on one website origin. API responses must never be cached. No public HTTP listener or worker IP is introduced. CloudFront terminates viewer TLS, so the private HTTP hop remains an explicit trust boundary.
