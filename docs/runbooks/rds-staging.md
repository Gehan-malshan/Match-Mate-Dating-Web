# Staging Single-AZ RDS operations

**Owner:** Infrastructure/DevOps and each service's data owner

**Scope:** `matchmate-staging-postgres`, `ap-south-1`; AWS Free Plan

**Applied state (2026-12-07):** RDS `available` in `ap-south-1a`, PostgreSQL 17.12 on `db.t4g.micro`, Single-AZ, encrypted 20 GiB gp2, private, one-day automated backups, RDS-managed master secret. Terraform reported no changes after apply. Seven service databases, 14 distinct role secrets, and all versioned migrations were created and verified. No application workloads are deployed on EKS.

## Provision and verify

The staging Terraform root enables `enable_postgres = true` in tracked `staging.auto.tfvars`. The ignored `terraform.tfvars` still holds the operator's EKS principal and current `/32` API address. Use profile `matchmate-terraform-staging` and run `terraform init`, `validate`, and a saved `plan` from `infrastructure/terraform/environments/staging`. Review that the only proposed actions are additions of database subnets, route tables, RDS resources, and the EKS private-egress dependency marker. No EKS, Jenkins, ECR, or existing network resource may be replaced or destroyed. Apply the exact saved plan.

Verify with `aws rds describe-db-instances --db-instance-identifier matchmate-staging-postgres --region ap-south-1 --profile matchmate-terraform-staging`. Require `available`, `MultiAZ=false`, `PubliclyAccessible=false`, `StorageEncrypted=true`, one-day backup retention, two-zone DB subnet group, and a nonempty `MasterUserSecret.SecretArn`. Check parameter group `rds.force_ssl=1`, automated backup state, and private SG ingress from only the EKS worker group. Do not print the master secret value. A private RDS endpoint will not answer directly from a laptop.

## Service database bootstrap and migrations

The databases are `matchmate_account`, `matchmate_event`, `matchmate_booking`, `matchmate_payment`, `matchmate_matchmaking`, `matchmate_notification`, and `matchmate_moderation`. Each has distinct application and migration roles with separate Secrets Manager credentials. Public CONNECT is revoked on all seven; application roles are denied other service databases and DDL rights. The bootstrap tool at `infrastructure/db-bootstrap` runs through the existing SSM-managed Jenkins host, adding only temporary private security-group rules. It removes those rules and the local tunnel on exit. From the repository root, run `./infrastructure/db-bootstrap/run-staging.ps1 -RunMigrations` to reconcile and migrate, or `-VerifyMigrations` to check schema versions and privileges. The verified versions are Account 2, Event 6, Booking 6, Payment 1, Matchmaking 2, Notification 5, and Moderation 1. Do not run development seeds in staging.

Before application rollout, create workload-scoped IAM access so each pod can read only its own application secret and a separate migration job can read only its migration secret. Provide the AWS RDS CA bundle to the workloads for certificate-verified TLS (`sslmode=verify-full`). The tunnel's bootstrap connection uses TLS plus SSM transport, but hostname verification is a separate deployment gate. Never put credentials in Terraform variables, state, shell history, Jenkins logs, or Git.

## Backups and restore

Automated backups retain one day. On 2026-12-07 an encrypted manual snapshot was restored to a **separate private `db.t4g.micro` instance in `ap-south-1b`**, while the source remained in `ap-south-1a`. The restored instance used its own no-ingress security group. A temporary SSM tunnel and narrowly scoped security-group rules allowed `run-staging.ps1 -DatabaseId matchmate-staging-postgres-restore-drill-20261207 -VerifyOnly` to confirm all seven schema versions and application permissions. The tunnel, temporary rules, drill instance, security group, and manual snapshot were deleted and their absence verified. A fresh Terraform plan reported no changes. This proves snapshot restoration of schema and roles, not a measured production RTO or automated point-in-time recovery.

For future restore drills, restore to a **new** instance; never overwrite the source. For one service, restore the entire instance to isolation and transfer only that service's logical database after owner validation. Check `LatestRestorableTime`, snapshot status, and backup failures daily. There is no standby or zone failover. Measure RPO/RTO in a timed drill before setting recovery objectives.

## Incidents and cost

Investigate RDS events, CloudWatch PostgreSQL/upgrade logs, `CPUUtilization`, `FreeStorageSpace`, `DatabaseConnections`, and `FreeableMemory`. Application pools must reconnect after outages. Never log SQL containing private data or credentials. The USD 80 budget is an alert, not a cap; check Billing/credits daily. `prevent_destroy`, deletion protection, and final snapshot are intentional; retirement requires a separate reviewed plan, data-owner sign-off, final backup check, and explicit change to those guards.
