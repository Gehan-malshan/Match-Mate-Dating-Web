# Staging automation scripts

bootstrap-jenkins.sh installs the private Ubuntu controller tools through AWS Systems Manager. It verifies official Go and Node archive checksums, installs the pinned Bun release, configures loopback SSH and the Jenkins listener, creates a private administrator password file and installs required plugins. Public package files are readable by package managers and build users. Credential files remain owner-only. Run only on the intended Terraform-managed host as root.

After plugin installation, configure-jenkins.groovy is installed as an init hook. It creates a one-executor SSH agent using known-host verification and two trusted SCM jobs. The controller has zero executors. The generated administrator password stays in /var/lib/jenkins/bootstrap-admin-password. Never print it in SSM logs or Git.

publish-staging-images.sh runs inside the protected-main Jenkins job. It requires the expected EC2 role, publishes nine immutable single-platform Linux images and produces image and digest artifacts. A failed or partial image set must not be promoted. The shared host is one trust domain and must never build untrusted pull requests with its publishing role.

Follow docs/runbooks/spot-rebuild.md for initialization order and live verification. Software installation alone does not establish pipeline or deployment health.
