# ADR-0010: Staging ECR image registry

- **Status:** Accepted for staging image storage only
- **Date:** 2026-12-04
- **Owners:** Infrastructure/DevOps
- **Related issue/PR/change:** Staging ECR Terraform steps 2–5
- **Supersedes:** None
- **Superseded by:** None

## Context

The deployed staging VPC has no container registry or workload platform. MatchMate has eight independently built backend images: Account, Event, Booking, Payment, Matchmaking, Notification, Moderation, and GraphQL Gateway. Jenkins image publication and deployment are later changes. The ECR registry in `ap-south-1` currently uses Basic scanning without scan-on-push rules and has no repositories.

## Decision drivers

- Preserve one independently deployable image per service.
- Make published image tags stable and retain rollback candidates.
- Bound storage from untagged build artifacts without deleting active tagged images.
- Scope scanning changes to MatchMate staging within the shared AWS account and region.

## Considered options

### Proposed: private ECR repositories and Basic scan on push

Create `matchmate/staging/<service>` repositories with immutable tags, AES-256 encryption, and `force_delete = false`. Expire untagged images after 14 days; keep tagged images until a deployment-aware retention rule is approved. Configure the regional Basic scanner to scan the `matchmate/staging/*` namespace on push. This keeps the first registry slice simple and avoids enabling paid enhanced scanning without a cost review.

### Alternative: mutable tags or immediate count-based retention

Mutable tags simplify repeated pushes but make deployments hard to reproduce. A count limit on all tagged images could remove a digest still used by a running or rollback deployment. Neither is selected for this slice.

## Decision

Use eight private repositories, one for each current backend Dockerfile, with immutable tags and the conservative lifecycle rule above. A separate root-level Terraform resource owns the account-and-region ECR scanning singleton; the reusable repository module does not. The scan-on-push filter matches `matchmate/staging/*`; other repositories remain at the registry's Basic/manual behavior. The user applied these resources on 2026-12-04. No image push or workload deployment is included in this decision.

## Consequences

### Positive

- Jenkins can publish each service independently using a unique build tag or digest.
- Tagged images stay available while release retention is unresolved.
- The scanning change has a narrow repository-name filter.

### Negative and trade-offs

- Tagged images accumulate storage charges until a safe retention policy is approved.
- An attempt to overwrite an existing tag fails; Jenkins must reuse the existing digest or create a unique tag.
- Basic scanning does not replace application dependency, secret, or source-code scanning.

### Risks and mitigations

- The scanning resource is a registry-wide singleton. Check its current configuration before each apply and coordinate any other repositories or Terraform roots in the same account and region.
- A future lifecycle change might remove an in-use digest. Preview its results and check deployment and rollback references before applying it.

## Compatibility and migration

This change defines image storage only. It changes no application API, event, database, or running workload. Existing staging network resources must remain unchanged in the plan. If ECR repositories later contain images, `force_delete = false` prevents accidental Terraform deletion until an explicit image-retention and migration decision is made.

## Security, privacy, safety, and operations

Repositories are private and use AES-256 encryption at rest. No AWS credentials, account IDs, or service secrets belong in Terraform variables or repository policies. Jenkins push and EKS pull roles need separate least-privilege designs. Review ECR storage, transfer, and scan costs against the staging budget. The frontend deployment path remains separate.

## Verification

Formatting, initialization, and validation passed. Terraform state contains eight repositories, eight lifecycle policies, and the registry scanning configuration. AWS reports all eight repositories with immutable tags and AES-256 encryption plus the intended Basic scan-on-push filter. A read-only plan after application reported no changes on 2026-12-04. Verify scan findings after the first image push and preview any future lifecycle-policy change.

## Documentation updates

Keep `infrastructure/terraform/README.md`, `infrastructure/terraform/modules/registry/README.md`, `docs/architecture/README.md`, and `docs/implementation/README.md` synchronized when this proposal changes or is accepted.
