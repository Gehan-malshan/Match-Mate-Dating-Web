# Staging workload launcher

The database mount uses the existing bootstrap credential format, including the `dbname` field.

Application pods set `MATCHMATE_RUNTIME_SERVICE` and `MATCHMATE_RUNTIME_SECRET_FILE` to import their CSI runtime JSON. The launcher checks required keys and rejects keys outside the named service's allowlist. See the [staging runtime runbook](../../../docs/runbooks/staging-runtime-configuration.md).

This tiny static Linux binary bridges CSI-mounted AWS Secrets Manager database JSON to the existing service URL environment variables. It has no AWS credentials or SDK; Pod Identity and the Secrets Store CSI provider mount the file. `install /runtime` copies the binary and bundled RDS CA to an ephemeral volume; `exec /service-binary` reads `MATCHMATE_DATABASE_SECRET_FILE`, sets `MATCHMATE_DATABASE_ENV`, and replaces itself with the service process. Supported destination names are `DATABASE_URL`, `BOOKING_DATABASE_URL`, `PAYMENT_DATABASE_URL`, and `NOTIFICATION_DATABASE_URL`.

The public CA file `certs/ap-south-1-bundle.pem` came from [AWS RDS regional trust store](https://truststore.pki.rds.amazonaws.com/ap-south-1/ap-south-1-bundle.pem) on 2026-12-08. SHA-256: `CA4A9DC14E06C3F84274EFF3FFED0E5D4D3463141593E1159EB4A0904DF6CD74`. Validate the CA trust path against AWS documentation before changing it. Update the image digest and restart pods after replacing the bundle.

Run `go -C infrastructure/kubernetes/workload-launcher test ./...`. The Jenkins `main` publisher builds and pushes a single Linux amd64 image to `matchmate/staging/workload-launcher`; it does not deploy it automatically. See [ADR-0018](../../../docs/adr/0018-staging-workload-secrets.md).
