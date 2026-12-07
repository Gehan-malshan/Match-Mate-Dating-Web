# Staging ECR registry module

Phase 07 proposes one additional repository for the static workload launcher. The eight-repository statements below describe the pre-Phase-07 applied state.

This module is applied through the staging Terraform root. It defines private ECR repositories for the seven Go domain services and the GraphQL gateway. Each repository uses `matchmate/staging/<service>` naming, immutable image tags, AES-256 encryption at rest, and `force_delete = false`. The root outputs their URLs for the Jenkins image publishing pipeline.

The per-repository lifecycle policy expires only **untagged** images after 14 days. Tagged images remain until the deployment and rollback retention policy is approved. Before adding a rule for tagged images, preview it against real images and verify that active and rollback digests remain available.

The ECR scanning setting is **not owned by this reusable module**. `environments/staging/registry-scanning.tf` manages the account-and-region registry singleton: Basic scanning, scan on push for `matchmate/staging/*`. This can affect other repositories in the same AWS account and region if its filters are later changed. Before this change, the registry used `BASIC` with no rules and had no repositories in `ap-south-1`. After application, AWS shows all eight immutable AES-256 repositories and the intended scan-on-push filter; a subsequent Terraform plan reports no drift.

Jenkins must use a new tag for every pushed build, or check whether that exact tag already exists and reuse the image. Deploy by immutable tag or digest. Do not push `latest`. Basic scanning covers supported operating-system vulnerabilities; pipeline dependency and application scans remain separate work. See [ADR-0010](../../../../docs/adr/0010-staging-ecr-registry.md).

The root Jenkinsfile publishes all eight images only after its tests pass on `main`, using `sha-<12-character-commit>-b<build-number>` tags. The stage requires the dedicated `matchmate-jenkins-ecr-staging` IAM user bound to Jenkins credential `matchmate-ecr-staging-push`. The first push succeeded, but the tagged OCI index was unsupported by Basic Scanning; Jenkins now exports a single-platform manifest for each new tag. The next push must verify the tag's media type and scan findings. See the [publishing runbook](../../../../docs/runbooks/jenkins-ecr-publishing.md) for setup, verification, and rollback.

From the repository root, use the `matchmate-staging` AWS profile to run `terraform fmt -check -recursive infrastructure/terraform`, `terraform -chdir=infrastructure/terraform/environments/staging validate`, and a read-only `terraform plan`. Review costs, lifecycle-policy previews, and registry-wide effects before future changes. ECR stores images; it does not deploy services.
