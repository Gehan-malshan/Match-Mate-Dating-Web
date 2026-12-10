# Private Single-AZ PostgreSQL

This module creates one encrypted Single-AZ RDS PostgreSQL DB instance. Its DB subnet group spans two isolated subnets, but the database has no standby. It has no public address and accepts TCP 5432 only from the EKS worker security group. RDS manages the master password in Secrets Manager; no password value enters Terraform state. PostgreSQL requires TLS, exports database and upgrade logs, retains automated backups for one day, and requires a final snapshot on deletion. Deletion protection and Terraform `prevent_destroy` are both enabled.

The module creates **infrastructure only**. MatchMate's seven logical databases, distinct application and migration roles, per-service secrets, migrations, application workloads, and a restore drill are separate operational steps. Do not connect a service with the master role. The shared instance has a common failure and maintenance domain and no availability-zone failover.

See [ADR-0015](../../../../docs/adr/0015-staging-single-az-postgres.md) and the [RDS runbook](../../../../docs/runbooks/rds-staging.md).
The staging PostgreSQL instance can be retained with EKS disabled. In that state Terraform removes the EKS client ingress rule and preserves the database, subnet group and stored data.
