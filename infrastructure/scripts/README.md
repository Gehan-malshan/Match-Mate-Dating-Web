# Staging automation scripts

Run [shutdown-aws.ps1](shutdown-aws.ps1) or [restore-aws.ps1](restore-aws.ps1) without parameters for preflight only. Read the [destructive reset runbook](../../docs/runbooks/disposable-staging.md) before adding `-Execute`. The lifecycle helpers are internal. The local operator journal records progress, never application data.

ADR-0021: `bootstrap-owner.ps1` now provisions the private administrator as username `admin` with an operator-held password; it does not generate or require a TOTP seed. An email is optional for a new bootstrap. Existing stored credentials remain usable. The separate `confirm-owner-mfa.ps1` is retained only for historical records and is not part of current sign-in. Staging registration stays off in `publish-frontend.sh` until Account migration 3 and Account/gateway images are promoted; email delivery and online payment remain off. See the Account runbook for the two-step release.

confirm-owner-mfa.ps1 is the interactive final step after the owner adds the private setup seed to their authenticator. It prompts for a hidden one-time code and sends the code and email through a temporary Kubernetes Secret. Job arguments contain environment references rather than their values. It confirms the existing MFA record without replacing it, revokes old sessions and removes the temporary Job and Secret. Wait for a fresh code before the first browser login.

bootstrap-owner.ps1 creates a private first administrator through a short-lived, Account-owned Kubernetes Job. Supply the owner's actual email, nickname and ISO date of birth interactively. It generates the initial password and authenticator seed in AWS Secrets Manager, passes inputs through a temporary Kubernetes Secret and cleans temporary resources. Do not place personal inputs in Git, CI logs or shared examples. It leaves MFA unconfirmed and refuses to replace an existing administrator. Account must already be healthy with the new bootstrap binary. See the Account README and Spot rebuild runbook.

bootstrap-observability.ps1 creates the private Grafana admin secret in Secrets Manager and Kubernetes. publish-frontend.sh builds against the approved website URL in infrastructure/deployments/staging.json, uploads hashed assets before index.html, retains older assets for rollback and never handles backend secrets. Jenkins may write only this frontend bucket, not the Terraform state bucket.

The staging publisher sets frontend capability flags for closed registration, email delivery, and online checkout. This makes unavailable actions explain their status before making requests. The corresponding GraphQL gateway flags remain mandatory enforcement; changing the frontend bundle alone does not reopen a service. Reenable only after the verification/email and PayHere rollout gates pass, then rebuild and republish.

bootstrap-jenkins.sh installs the private Ubuntu controller tools through AWS Systems Manager. It verifies official Go and Node archive checksums, installs the pinned Bun release, configures loopback SSH and the Jenkins listener, creates a private administrator password file and installs required plugins. Public package files are readable by package managers and build users. Credential files remain owner-only. Run only on the intended Terraform-managed host as root.

After plugin installation, configure-jenkins.groovy is installed as an init hook. It creates a one-executor SSH agent using known-host verification and two trusted SCM jobs. The controller has zero executors. The generated administrator password stays in /var/lib/jenkins/bootstrap-admin-password. Never print it in SSM logs or Git.

publish-staging-images.sh runs inside the protected-main Jenkins job. It requires the expected EC2 role, publishes nine immutable single-platform Linux images and produces image and digest artifacts. A failed or partial image set must not be promoted. The shared host is one trust domain and must never build untrusted pull requests with its publishing role.

Follow docs/runbooks/spot-rebuild.md for initialization order and live verification. Software installation alone does not establish pipeline or deployment health.
