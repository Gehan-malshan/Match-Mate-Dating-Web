# Staging workload database identities and secret mounts

**Scope:** `matchmate-staging` EKS, `ap-south-1`. See [ADR-0018](../adr/0018-staging-workload-secrets.md).

## Verified state on 2026-12-08

PR #45 merged as `661513fa174c5820e5a17d48ca34e3c999c6119d`. Its saved Terraform plan applied with 45 additions and no changes or destroys. A fresh plan reported **No changes**. The `aws-secrets-store-csi-driver-provider` add-on is `ACTIVE` at `v3.2.0-eksbuild.1` with no health issues. Both the provider and CSI driver DaemonSets in `aws-secrets-manager` have 2/2 ready pods. Fourteen service database Pod Identity associations exist, one `app` and one `migrate` association for each of the seven owners. The launcher Go tests and a local single-platform `linux/amd64` Docker build passed.

Phase 07 image publishing is complete. EC2 Jenkins `matchmate-ecr-publish` build #1 succeeded on reviewed `main` commit `fa14acf80b711576908365eeb378ee07343ee163` and published all nine images under `sha-fa14acf80b71-ec2-b1`. Both Jenkins artifacts contain nine references. The digests match ECR, all manifests are single Linux amd64 images, and ECR Basic Scanning completed with zero reported findings for all nine. Basic scans cover OS packages. The active Argo CD Applications remain bootstrap, RabbitMQ, and root. Application workloads still require runtime configuration and deployment.

### Remaining rollout gates, in order

1. For subsequent releases, use the [EC2 publishing job](jenkins-ecr-publishing.md#ec2-publishing-job). Verify the full artifact set, immutable image digests, and scans before promotion.
2. Prepare internal and external settings using the [runtime configuration runbook](staging-runtime-configuration.md). Provider inputs and verified HTTPS settings are required before enabling their corresponding application workflows.
3. The [deployment slices](staging-workload-rollout.md) provide migration Jobs, service Deployments, private Services, pinned digests, probes, resource bounds, network policies, and separate app and migrate CSI mounts. Register each owner in a restricted child Argo CD Application only after its dependencies are ready. Promote one owner at a time through `gehan` and a reviewed PR to `main`.
4. On the live cluster, verify owner database connection with `verify-full` TLS and the regional RDS CA. Test that an app identity cannot read its migration secret or another owner's secret, and that the migration identity cannot read the app secret. Inspect only success/failure and identity metadata; never print a mounted credential.
5. Deploy the GraphQL gateway after its dependencies, then run private service, role authorization, moderation, booking, payment, notification, and frontend smoke journeys. Record deployment digests, Argo CD health, rollback revisions, and remaining external-provider gates.

## Procedure

1. On `gehan`, run the launcher Go tests, `terraform fmt -check`, `terraform validate`, and a saved plan. Require only the planned CSI add-on, launcher ECR repository, and fourteen service/kind-scoped roles, inline policies, and Pod Identity associations. Check every IAM policy refers to exactly one existing secret ARN; no `GetSecretValue` data enters state. Merge the reviewed PR to `main` before applying the saved plan. Re-plan if the source or state changes.
2. Apply the exact saved Terraform plan. Verify the `aws-secrets-store-csi-driver-provider` add-on is `ACTIVE` and provider/driver pods are Running. Verify the fourteen associations use `matchmate-<service>` namespaces and separate `<service>-app` / `<service>-migrate` accounts. These associations can exist before their ServiceAccounts.
3. Publish the launcher with the [trusted EC2 Jenkins `main` job](jenkins-ecr-publishing.md#ec2-publishing-job). Confirm a single Linux amd64 manifest, immutable tag, ECR scan, and digest. Resolve the digest before referencing it in a workload.
4. For each service, create a namespaced `SecretProviderClass` referencing only `matchmate/staging/<service>/database/app` and set `usePodIdentity: "true"`. Use a separate class for migration. Mount the class in the matching pod, run the pinned launcher image as an init container with `install /runtime`, and run `/runtime/workload-launcher exec /<binary>` in the service container. Both containers must use the same non-root UID and an ephemeral shared volume; only the service container mounts the credential file. Do not sync the secret into a Kubernetes Secret unless a separate decision approves that copy.
5. Use `kubectl describe pod` to diagnose CSI mount/Pod Identity errors; never display the mounted JSON in a terminal, log, PR, or ticket. Confirm the application can connect to its own database with hostname-verified TLS and cannot connect to another service database. Confirm an app pod cannot read its migration secret and vice versa.
6. A credential rotation changes the value in Secrets Manager, but an already running Go process keeps the URL it received at startup. Restart the affected deployment after rotation, confirm connection, then retire the old credential according to the database owner's procedure. For a failed mount, repair IAM/CSI and restart the pod; do not bypass with `sslmode=require` or a copied development password.

**Current limit:** This source prepares database secret delivery. Application, broker, JWT, moderation, notification, and payment runtime settings still require deployment-specific configuration and validation before any workload is registered with Argo CD.
