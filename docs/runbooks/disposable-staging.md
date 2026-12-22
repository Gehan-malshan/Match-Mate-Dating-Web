# Shut down and rebuild disposable staging

This is a **permanent reset** for the MatchMate training stack in Mumbai. Use the [Spot rebuild](spot-rebuild.md) instead if you need to keep any accounts, reservations, images, audit records, history or snapshots. The reset cannot undo deletion. It does not close the AWS account or touch unrelated projects.

## Before the first shutdown

1. Deploy protected main to [Vercel](https://match-mate-dating-web.vercel.app/) via Git and to [CloudFront](https://dnv6vo8dv7ehr.cloudfront.net/) via Jenkins. Both hosts must return the practice-v2 marker. Use the production hostname and the same-origin GraphQL rewrite. The shutdown refuses a deployment without the practice preview marker. In a private window, block the GraphQL request with browser developer tools and reload. Verify the original landing carousel, six fictional events at `/events`, disabled reservations on event details and twenty profiles at `/sample-community`. Unblock the request and reload.
2. Run Windows PowerShell **7.4 or newer** (`pwsh`) from the repository root. Use the clean, trusted main checkout, existing ignored staging Terraform inputs, authenticated non-root `matchmate-terraform-staging` AWS profile, Git, Terraform with the locked provider, Go 1.26, AWS CLI v2, Session Manager plugin and kubectl. The apply commands verify identity, environment and Git revision. Credentials must allow the scoped Terraform changes, ECR pull and push, bucket version operations, secret lifecycle, RDS deletion, SSM and EKS administration. The operator must match the EKS access entry.
3. Finish any release or infrastructure operations. Use one workstation. Reserve local ports 15432 and 15672. Keep the checkout, ignored inputs, and **%LOCALAPPDATA%\MatchMate\staging** on an encrypted disk. Keep the same Windows user profile. Never post, commit or clean this directory. The commands install a pinned crane tool there using Go. Internet access is required.
4. Check AWS authentication and preview the target scope. Until the first deploy the preview reports a missing preview marker. Neither preview runs a Terraform apply.

```powershell
aws sts get-caller-identity --profile matchmate-terraform-staging
pwsh -NoProfile -File .\infrastructure\scripts\shutdown-aws.ps1
```

## One command to retire AWS

```powershell
pwsh -NoProfile -File .\infrastructure\scripts\shutdown-aws.ps1 -Execute
```

Read the scope and type **ERASE matchmate-staging** only if every record is disposable. Keep PowerShell open through completion. A resumed shutdown uses the previously confirmed journal.

| Phase | Effect |
| --- | --- |
| Prepare | Validate the deployment and staging identifiers. Pull the release images referenced by the Kubernetes manifests to a local OCI layout. Check each manifest, configuration and layer against the committed digests. No database or log export runs. |
| Park | Leave CloudFront enabled and detach its API routes while the origin still exists. Check the private S3 origin and both web builds before retiring compute. Set the release parameter to offline and restrict the GitHub trigger to reading it. The workflow skips Jenkins. |
| Retire | Cancel the persistent Spot request. Terraform removes the controller, EKS and worker, private ALB and VPC origin, NAT and associated addresses. |
| Discard | Check RDS resource identity. Disable deletion protection for this instance only. Delete it without a final snapshot, request automated backup deletion and remove inventoried manual snapshots of that resource. Force-delete the named application secrets without recovery. Terraform reconciles the missing resources and removes the database network and log groups. |
| Clean | Delete detached inventoried disks including retained Jenkins and Kubernetes volumes. Empty the project's nine ECR repositories. Keep the website bucket, all versions, its access policy and the enabled distribution. |
| Park state | Take the backend lock, save and read back Windows DPAPI-encrypted state and remove remote state and lock versions. Verify the parked resources. |

**While offline** visitors can open the same preview on CloudFront or Vercel. It never accepts sign-ins, changes, or reservations. Public API failures, including a five-second timeout, also activate this preview on reload. It does not expose previously registered people. CloudFront serves the static bundle through S3. The same-origin API probe fails without a backend and triggers the preview.

For a frontend-only release while Jenkins is offline, verify the target account and bucket in `infrastructure/deployments/staging.json`. From a clean checkout of the merged revision with AWS credentials for staging, run `bash infrastructure/scripts/publish-frontend.sh` with Bun, jq and the AWS CLI. This uploads assets before replacing the HTML and keeps previous hashed assets for rollback. To roll back, republish the previous known-good static revision. Verify both hosts in private windows. No Terraform apply or backend restart is needed.

The static site continues to incur S3 storage and request usage and may incur CloudFront charges. Empty repositories, the empty state bucket, IAM, SSM metadata and the VPC foundation remain. Usage accrued before shutdown, data transfer, requests, other regions, independent subscriptions, taxes and unrelated resources can still appear on a bill. Review AWS Billing by service and region when usage data updates. Check for orphaned public IPv4 addresses, unattached volumes, snapshots, backups and other projects separately. The tool is not an account-wide cost guarantee.

## One command to start fresh

```powershell
pwsh -NoProfile -File .\infrastructure\scripts\restore-aws.ps1 -Execute
```

This resumes billing. Omit `-Execute` to verify local files only after authenticating. Use the same operator and unchanged Kubernetes image pins. Avoid changes to main and versioned schemas during a cycle.

1. Validate image checksums and decrypt the parked infrastructure state. Recreate the S3 object only if absent or identical. Terraform creates private RDS and the Spot Jenkins controller before EKS needs the database secrets.
2. Bootstrap the controller over SSM, seven isolated databases, app and migration identities, owner migrations and privilege checks. Publish the saved OCI artifacts to their original ECR repositories by digest.
3. Write the current operator IPv4 as a single /32 into ignored `infrastructure/terraform/environments/staging/zz-operator.auto.tfvars`. This file takes precedence over the old list. Rebuild NAT, EKS and private origin while the API remains disconnected.
4. Install checksum-pinned Argo CD, provision RabbitMQ and Grafana credentials, generate runtime secrets and sync the registered applications. Wait for Synced and Healthy at the main revision. Payment and Notification workloads retain their existing inactive configuration.
5. Bootstrap the administrator with a new random password in `matchmate/staging/account/bootstrap-admin`. Use AWS Secrets Manager privately. Old credentials no longer work. Initialize twenty fictional profiles without credentials, six free practice events with future dates and twenty confirmed sample seats. This fresh catalog reuses names and capacities. There is no image upload, old account or booking recovery.
6. Run the Jenkins main release synchronously, reconnect the CloudFront API origin and restore the GitHub trigger. Check both websites for the preview marker and six free, open events. Verify a new member can register, reserve a seat and see it in their bookings. Check the admin registration list, Argo CD applications and Grafana targets.

## Failure and recovery

- Rerun the **same command** after resolving an error. The local journal records completed stages. Refresh an expired AWS session using the original non-root profile. Interrupted work can still cost money. Check SSM command history, Jenkins and Argo CD before retrying long builds. Prevent duplicate jobs.
- Do not run a separate Terraform apply, destroy, state migration, parallel release or another workstation against the parked stack. Empty S3 state is deliberate. If the journal, DPAPI identity or image cache is unavailable, stop and reconcile retained resources before attempting another plan. Never overwrite a different state or remove a lock without verifying its owner. Check for a stale local plaintext temporary file or registry auth file after a forced process termination.
- An unexpected change or pinned digest mismatch requires review. A changed public IP after EKS creation requires a reviewed single-address access update. Capacity or retired provider versions can require an infrastructure change. If data has already been deleted the only recovery provided here is a fresh start.
- Revert the code only while fully online. If you remove the offline behavior, deploy the previous web build and verify it before the next release. Review [ADR 0023](../adr/0023-disposable-staging.md) and the [test guide](../testing/README.md) before changing this process.
