# Staging RDS operations

**Owner:** Infrastructure/DevOps and each service's data owner  
**Scope:** `matchmate-staging-postgres`, `ap-south-1`

## Provision and verify

The staging Terraform root enables `enable_postgres = true` in tracked `staging.auto.tfvars`. The ignored `terraform.tfvars` still holds the operator's EKS principal and current `/32` API address. Use profile `matchmate-terraform-staging` and run `terraform init`, `validate`, and a saved `plan` from `infrastructure/terraform/environments/staging`. Review that the only proposed actions are additions of database subnets, route tables, RDS resources, and the EKS private-egress dependency marker. No EKS, Jenkins, ECR, or existing network resource may be replaced or destroyed. Apply the exact saved plan.

Verify with `aws rds describe-db-instances --db-instance-identifier matchmate-staging-postgres --region ap-south-1 --profile matchmate-terraform-staging`. Require `available`, `MultiAZ=true`, `PubliclyAccessible=false`, `StorageEncrypted=true`, seven-day backup retention, two-zone DB subnet group, and a nonempty `MasterUserSecret.SecretArn`. Check parameter group `rds.force_ssl=1`, automated backup state, and private SG ingress from only the EKS worker group. Do not print the master secret value. A private RDS endpoint will not answer directly from a laptop.

## Service database bootstrap and migrations

Before deploying any service, create `matchmate_account`, `matchmate_event`, `matchmate_booking`, `matchmate_payment`, `matchmate_matchmaking`, `matchmate_notification`, and `matchmate_moderation`. Give each service a distinct application role and migration role, revoke public database CONNECT, and keep credentials in Secrets Manager with access scoped to the service. Run that service's versioned migrations using its migration role and embedded migration image; do not run development seed data in staging. Test application role access to its own database and denial to another service database. This bootstrap is **not performed by Terraform** and remains a deployment gate until verified. Do not put credentials in Terraform variables, state, shell history, Jenkins logs, or Git.

## Backups, failover, and restore

Automated backups retain seven days. For a restore drill, restore to a **new** instance in the private DB subnet group with a separate restrictive security group, verify seven databases and a controlled test record, then remove the drill instance after evidence is recorded. Never restore over the live staging instance. For one service, restore the entire instance to isolation and transfer only that service's logical database after owner validation. Check `LatestRestorableTime`, snapshot status, and backup failures daily. Multi-AZ standby is not a backup. Record RPO/RTO from the drill before claiming a recovery target. A controlled failover test must be scheduled because it interrupts active connections.

## Incidents and cost

Investigate RDS events, CloudWatch PostgreSQL/upgrade logs, `CPUUtilization`, `FreeStorageSpace`, `DatabaseConnections`, and `FreeableMemory`. Application pools must reconnect after failover. Never log SQL containing private data or credentials. This Multi-AZ instance accrues charges while idle; the USD 80 budget is an alert, not a cap. Check Billing/credits daily. `prevent_destroy`, deletion protection, and final snapshot are intentional; retirement requires a separate reviewed plan, data-owner sign-off, final backup check, and explicit change to those guards.
