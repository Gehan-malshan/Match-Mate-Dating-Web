# ADR-0015: Private Single-AZ PostgreSQL on AWS Free Plan

- **Status:** Accepted
- **Date:** 2026-12-07
- **Owners:** Infrastructure/DevOps and service owners
- **Related change:** Free Plan staging RDS Terraform change
- **Supersedes:** None

## Context and options

MatchMate's seven services need durable PostgreSQL, but staging EKS has no database. AWS rejected a Multi-AZ RDS create request with `FreeTierRestrictionError`. This account's Free Plan excludes RDS deployments other than Single-AZ, and the user chose to keep the Free Plan. PostgreSQL in one EKS pod would also be single-zone and require cluster storage operations. A private Single-AZ RDS instance is the managed staging option available now.

## Decision

Provision one private PostgreSQL 17.12 `db.t4g.micro` Single-AZ RDS instance with 20 GiB gp2 storage, encrypted storage, a one-day automated backup, RDS-managed master secret, required TLS, deletion protection, and a final snapshot on retirement. Its DB subnet group spans two isolated subnets across zones, but the active database occupies only one zone. The RDS security group admits port 5432 only from the EKS worker security group. Each service must receive its own logical database, role, secret, and migration process before workload rollout. Applications never use the master role.

## Consequences and risks

This instance is **not highly available**. A database-zone failure interrupts all services until recovery. One-day backup retention is a short point-in-time recovery window. The seven databases share compute, storage, backup, and failure domains even while retaining separate ownership and credentials. Multi-AZ can be revisited only after an explicit AWS account-plan decision. The EKS worker security group is broader than per-pod access; database credentials and future network policy must narrow access. A single-service restore needs an isolated instance restore and logical transfer.

## Rollout, recovery, and verification

Terraform first adds dedicated subnets, route tables, security group, parameter group, log groups, and RDS. Bootstrap creates seven service databases and least-privilege roles without storing passwords in Terraform state or Git. Run each service's versioned migrations against only its own database, then prove a backup restore to an isolated instance. Review a saved plan for zero updates/deletes to existing infrastructure before apply. `prevent_destroy` and RDS deletion protection require a separate reviewed retirement change. See the [RDS runbook](../runbooks/rds-staging.md).
