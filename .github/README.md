# GitHub Configuration

Protected-main application changes use staging-release-trigger.yml to assume a short-lived AWS OIDC role and queue the EC2 Jenkins job through SSM. The role is trusted only by this repository's main ref, reads one nonsecret instance-ID parameter, and can invoke only the fixed MatchMate-QueueMainRelease document on the current Jenkins host. It cannot submit arbitrary shell commands. GetCommandInvocation needs a wildcard resource because that API has no resource-level authorization. The workflow checks command success and creates no public Jenkins endpoint. Review application image digests before GitOps promotion. Manifest-only promotions do not retrigger image builds.

The Spot rebuild adds Terraform mock-provider plan tests to staging-database-infrastructure.yml. They run without AWS credentials after format and validation. Source policy additionally verifies the gateway's private ALB NodePort rules while service-owner APIs remain ClusterIP. See ADR-0020 and docs/runbooks/spot-rebuild.md.

Staging Argo CD reads non-secret Kubernetes manifests from reviewed `main` commits. The initial bootstrap is limited to `argocd` namespace resources and a harmless ConfigMap; see [ADR-0016](../docs/adr/0016-staging-gitops-bootstrap.md). The always-running `staging-gitops-source.yml` check validates source YAML and rejects unsafe GitOps policy on every PR without AWS credentials. Jenkins builds/pushes images but has no Argo CD or Kubernetes deploy step. Future image promotion requires a reviewed manifest change.

**Applied main protection (2026-12-07):** `main` requires a pull request, an up-to-date passing `source-policy` check, and resolved conversations. The rule applies to administrators and disallows force pushes and branch deletion. It currently requires **zero approving reviews** so a single maintainer can merge; a second maintainer should raise that to at least one. Path-specific application tests are still separate checks and should be made required as their always-running aggregate gates mature. Verify with `gh api repos/Gehan-malshan/Match-Mate-Dating-Web/branches/main/protection` before changing this setting.

Future repository templates, ownership rules, dependency automation, security configuration, and GitHub Actions workflows will be maintained under this directory.

## Current governance

- `pull_request_template.md` enforces before/after, impact, testing, documentation, migration, security, and rollback review.
- Root `AGENTS.md` defines mandatory engineering behavior.
- `workflows/staging-database-infrastructure.yml` checks Terraform formatting/validation and compiles/vets the staging database bootstrap tool on affected pull requests and `main`. It has read-only repository permission and no AWS credentials; applying infrastructure, running migrations, and restore drills remain controlled operations.

## Planned CI/CD

The root `Jenkinsfile` currently runs frontend, Go, and Event browser checks on Windows. On a trusted `main` build it then builds and pushes eight immutable staging images to ECR. Build #13 published and scanned eight images. It does not deploy workloads; see the [Jenkins publishing runbook](../docs/runbooks/jenkins-ecr-publishing.md). Use `gehan` for development and merge validated changes to `main` as the production branch. The EC2 Jenkins controller has zero built-in executors and a verified application restore drill. A separate Unix account on the same `m7i-flex.large` host runs one local SSH agent. `Jenkinsfile.linux` validates `gehan`; build #8 passed frontend, Go, and Event browser checks with Compose teardown. It has no ECR credentials or publishing stage. The Windows job remains active until a trusted Linux ECR stage with a scoped role is separately verified. See the [single-host runbook](../docs/runbooks/jenkins-single-host.md). The workflow below is the broader target design.

```text
Pull request -> always-running CI gate
 -> documentation/contracts
 -> affected frontend/service tests
 -> migration and security checks
 -> one aggregate required result

Merge to main -> build changed image once -> scan/SBOM/sign -> registry
 -> staging deploy -> smoke/E2E -> protected production approval
 -> progressive production rollout -> verify/rollback criteria
```

Use reusable workflows for Go services, frontend, container build, and deployment. Use path-aware change detection while keeping an always-running required gate. Grant minimum workflow permissions, pin third-party actions to immutable SHAs, and prefer OIDC over long-lived cloud credentials.

Do not add deployment until a component is buildable and a target environment/runbook is approved.

