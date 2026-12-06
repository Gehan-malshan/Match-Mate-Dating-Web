# Private Multi-AZ PostgreSQL

This module creates one encrypted RDS PostgreSQL DB instance with synchronous standby in another availability zone. It uses two isolated database subnets, has no public address, and accepts TCP 5432 only from the EKS worker security group. The master password is generated and rotated by RDS through Secrets Manager; no password value enters Terraform state. PostgreSQL requires TLS, exports database and upgrade logs, retains automated backups for seven days, and requires a final snapshot on deletion. Deletion protection and Terraform `prevent_destroy` are both enabled.

The module creates **infrastructure only**. MatchMate's seven logical databases, distinct application and migration roles, per-service secrets, migrations, application workloads, and a restore drill are separate operational steps. Do not connect a service with the master role. The shared instance still has a common failure and maintenance domain; Multi-AZ standby cannot serve reads.

See [ADR-0015](../../../../docs/adr/0015-staging-multi-az-postgres.md) and the [RDS runbook](../../../../docs/runbooks/rds-staging.md).
