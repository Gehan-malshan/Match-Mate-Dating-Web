# Staging database bootstrap

The [fresh-start controller](../scripts/restore-aws.ps1) invokes `run-staging.ps1 -SeedPractice` only after migrations and administrator creation. The operator reads `frontend/apps/web/src/practice.json`, uses separate migration credentials and refuses to merge into populated service tables. The fictional accounts have no credentials and no private matchmaking preferences. No messages or payments are generated.

The controller instance and security group now resolve from Terraform outputs on every run. The deleted instance ID is no longer embedded in the script. Follow the Spot rebuild runbook for database-before-EKS ordering.

This one-shot tool creates the seven service-owned logical databases, separate application and migration roles, and per-role AWS Secrets Manager credentials on the private staging RDS instance. It is idempotent: existing secret values are reused, and database/role operations reconcile privileges. It never prints passwords or connection strings. It runs through an operator-controlled, temporary AWS Session Manager tunnel to the private RDS endpoint; the temporary Jenkins-to-RDS security-group rules must be removed immediately after the run.

From the repository root, run `./infrastructure/db-bootstrap/run-staging.ps1 -RunMigrations` to reconcile roles and apply service migrations. Run it with `-VerifyMigrations` to check seven schema versions and application permissions. The script manages temporary private security-group rules and an SSM tunnel and removes them on exit. The Go tool requires `MATCHMATE_DB_BOOTSTRAP=staging`, `DB_TUNNEL_PORT`, `RDS_MASTER_SECRET_ARN`, `DB_HOST`, `AWS_PROFILE=matchmate-terraform-staging`, and `AWS_REGION=ap-south-1`. The master password stays in process memory. The tool uses TLS over the SSM tunnel. Application credentials are stored as JSON secrets at `matchmate/staging/<service>/database/{app,migrate}`. Owner services must retrieve their own secret through scoped IAM before deployment.

For an isolated restored copy, use `-DatabaseId matchmate-staging-postgres-restore-drill-20261207 -VerifyOnly`. This connects with the existing application credentials from the snapshot and verifies the seven migrated schemas without changing data. The restored instance must have its own isolated security group and must be removed after the drill.

See the [RDS runbook](../../../docs/runbooks/rds-staging.md) for access, migrations, verification, and cleanup. Do not use the tool on production databases without a separate reviewed plan.
The separate runtime initializer provisions internal staging values in AWS Secrets Manager and configures restricted broker application users. Follow the [staging runtime runbook](../../docs/runbooks/staging-runtime-configuration.md).
