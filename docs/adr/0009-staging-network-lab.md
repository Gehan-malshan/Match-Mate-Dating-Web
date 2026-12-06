# ADR-0009: Two-zone staging network learning lab

- **Status:** Superseded for private egress by ADR-0014; retained as the original network decision
- **Date:** 2026-12-04
- **Owners:** Infrastructure/DevOps
- **Related issue/PR/change:** Phase 2 staging Terraform network steps 1–3
- **Supersedes:** None
- **Superseded by:** ADR-0014 for the private routing and EKS enablement decision

## Context

MatchMate has an S3-backed Terraform staging root but no application infrastructure. The team wants to learn AWS networking before evaluating EKS. Production orchestration remains undecided in the system architecture.

## Decision drivers

- Demonstrate reproducible networking across two availability zones.
- Keep initial staging spend bounded while egress and workload costs are unknown.
- Provide subnet outputs for a later, separately reviewed EKS experiment.

## Considered options

### Proposed: public and private subnets without NAT

One VPC has two public and two private `/24` subnets across two zones. Public subnets route through an internet gateway; private subnets have VPC-local routes only. This is useful for Terraform and routing validation but cannot run private workloads that need outbound internet or AWS APIs without further configuration.

### Alternative: private subnets with NAT gateways now

This would support outbound IPv4 access sooner but incurs hourly and traffic charges. One gateway would introduce a single-zone dependency; one per zone increases cost. Defer until workload egress and monthly cost are reviewed.

## Decision

Use the no-NAT topology for the **staging learning lab only**, with `10.40.0.0/16`, public `10.40.0.0/24` and `10.40.1.0/24`, private `10.40.10.0/24` and `10.40.11.0/24`. Terraform selects the first two sorted available zone names in `ap-south-1`. Public subnets carry EKS public-load-balancer discovery tags, private subnets carry internal-load-balancer discovery tags. Public IP auto-assignment is disabled. The user applied the network on 2026-12-04; a subsequent plan reported no changes. Production EKS remains an open decision.

## Consequences

### Positive

- The network can be reviewed and validated in code before provisioning.
- The initial proposal contains no NAT gateway, public IPv4 allocation, worker node, or cluster.

### Negative and trade-offs

- Private subnets have no outbound internet route. ECR pulls, external PayHere/email calls, package downloads, and some AWS API access require a later egress solution.
- CIDR overlap with existing or future peered networks and zone suitability must be checked before apply.

### Risks and mitigations

- Egress cost or reachability may be underestimated. Price and test the selected NAT/endpoint design separately before deploying workloads.
- Zone names are account-specific. Confirm selected zones in the plan and document any later zone change before replacing subnets.

## Compatibility and migration

This adds only Terraform network definitions and outputs. It changes no application API, event, database, or current Compose deployment. Do not manually delete the S3 state bucket; it is outside this root. Future NAT, endpoints, security groups, or EKS must be reviewed as separate changes.

## Security, privacy, safety, and operations

All four subnets disable automatic public IPv4 assignment. The internet gateway route applies only to public subnets. No user data or secrets are stored in this module. IAM access to plan/apply and state remains scoped separately. The team must define monitoring and teardown instructions before operating a cluster.

## Verification

Formatting, initialization, and validation passed. Terraform state contains the VPC, four subnets, internet gateway, route tables, route, and associations; `terraform plan -detailed-exitcode` returned no changes on 2026-12-04. Record a separate cost and egress decision before adding workloads or NAT/EKS resources.

## Documentation updates

Keep `infrastructure/terraform/README.md`, `infrastructure/terraform/modules/network/README.md`, and `docs/architecture/README.md` synchronized when this proposal changes or is accepted.
