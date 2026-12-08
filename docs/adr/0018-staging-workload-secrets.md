# ADR-0018: Staging workload database secret delivery

Status: Accepted for the staging deployment slice (2026-12-08).

## Context

RDS credentials exist as distinct application and migration JSON secrets for seven service-owned databases. The Go binaries consume PostgreSQL connection URLs. GitOps cannot carry passwords, and an application pod must not receive the migration credential. Kubernetes `secretKeyRef` cannot safely turn the existing structured secret into a verified-TLS URL.

## Decision

Terraform manages the EKS AWS Secrets Store CSI provider add-on, a separate Pod Identity IAM role and association for each service's application and migration ServiceAccount, and a repository for an immutable launcher image. Each database policy reads exactly one Secrets Manager secret. The role trust policy pins the cluster, namespace, and ServiceAccount. Terraform reads secret metadata only. ADR-0019 adds a separate owner-scoped runtime policy to application roles.

A service pod mounts only its own Secrets Manager JSON via `SecretProviderClass`. A non-root init container copies the static `workload-launcher` binary and the AWS ap-south-1 RDS CA bundle to an ephemeral shared volume. The application container runs the launcher, which reads the mounted JSON, validates the `verify-full` requirement and RDS hostname, constructs a URL with an explicit CA path, sets the service's expected database environment variable, and replaces itself with the service binary. Secret values are never committed or printed. Application and migration pods use separate identities and mounts.

The launcher image and each application image must be pinned by digest. Updating a secret requires a reviewed restart/rotation procedure because a running process does not re-read its environment. The CA bundle is pinned in source and must be updated before its trust chain expires or AWS rotates the relevant roots.

## Consequences and gates

- A missing secret, denied IAM request, malformed JSON, or non-verified TLS mode fails pod startup. No fallback to development credentials is allowed.
- The public AWS RDS CA certificate is source-controlled; its origin and SHA-256 are documented in the launcher README.
- The Pod Identity agent and CSI provider become startup dependencies. Readiness and events must reveal mount failures without leaking credentials.
- Broker, JWT, moderation, SMTP, PayHere, and Google OAuth secrets are **not** solved by this database mechanism until explicitly added with scoped policies and audited mappings.
- Production requires review of runtime secret rotation, broker TLS, and least-privilege access beyond staging.

## Rejected approaches

- Plaintext `Secret` YAML or connection strings in Terraform: would put credentials in Git or state.
- Sharing the database migration role with the API: would grant unnecessary schema privileges.
- Broad Secrets Manager read permissions: would defeat service data ownership.
