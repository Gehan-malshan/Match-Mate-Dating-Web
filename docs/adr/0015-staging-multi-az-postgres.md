# ADR-0015: Private Multi-AZ PostgreSQL for staging

- **Status:** Accepted
- **Date:** 2026-12-07
- **Owners:** Infrastructure/DevOps and service owners
- **Related change:** Staging RDS Terraform change
- **Supersedes:** None

## Context and options

MatchMate's seven services own separate PostgreSQL data, but the EKS staging cluster has no durable database. Running PostgreSQL in one EKS pod would couple storage and recovery to the worker cluster. A single-AZ RDS instance would be managed but still fail when its zone fails. Seven separate Multi-AZ instances would isolate each service's compute failure domain but multiply cost and operational work for this short-lived staging environment.

## Decision

Use one private, encrypted RDS PostgreSQL 17.12 Multi-AZ DB instance in two dedicated database subnets. The instance class is `db.t4g.small`, with 20 GiB gp3 storage, RDS-managed master password, required TLS, seven-day automated backups, deletion protection, and a required final snapshot. The RDS security group admits port 5432 only from the existing EKS worker security group. Each service must receive a separate logical database, role, secret, and migration process before application rollout. No service uses the master role or another service's database. The standby is for failover, not read scaling.

## Consequences and risks

This survives a primary-zone failure through managed failover and preserves a single endpoint, but still has a shared instance-level failure, upgrade, performance, backup, and restore domain. A Multi-AZ instance costs more than a single-AZ instance. The EKS worker security group is broader than individual pod identity; database roles and future network policy must narrow access. Instance-level point-in-time recovery restores all seven databases together to a new instance; a single-service restore requires an isolated restore plus logical export/import. No application deployment should claim full HA before service replicas, broker, ingress, and recovery drills are complete.

## Rollout, recovery, and verification

Terraform first adds dedicated subnets, route tables, security group, parameter group, log groups, and RDS. Bootstrap creates seven service databases and least-privilege roles without storing passwords in Terraform state or Git. Run each service's versioned migrations against only its own database, then prove a backup restore to an isolated instance. Review a saved plan for zero updates/deletes to existing infrastructure before apply. `prevent_destroy` and RDS deletion protection require a separate reviewed retirement change. See the [RDS runbook](../runbooks/rds-staging.md).
