# ADR-0019: Staging application runtime settings

Status: Accepted for staging.

## Context

ADR-0018 covers verified RDS connections and separates database migration from runtime access. A staging binary also needs its private upstream routes and the credentials needed by its domain.

## Decision

Git holds nonsecret service settings and owner-scoped CSI references. Terraform creates seven runtime secret containers and adds an exact ARN policy to each existing application Pod Identity. The migration policies stay restricted to the migration database credential. Terraform manages metadata and access only. An operator initializes the values through the AWS SDK outside Terraform and Git. The gateway uses private upstream routes and has no runtime secret.

Each application pod mounts its database credential and its runtime JSON separately. The launcher imports only the allowed keys for the declared service and fails if any required value is absent. Account owns the signing and MFA keys. Account, Booking, Matchmaking, Moderation, and Notification require a shared moderation token because the current service API uses a shared token. Only Account and Notification share the two notification direction tokens. A deliberate rotation must update those consumers together.

RabbitMQ application traffic uses the dedicated `matchmate-staging` vhost and six distinct untagged users. Permissions cover the shared exchange and consumer-owned queues that the binaries declare. The private broker currently uses AMQP without TLS. Broker TLS and stronger service-to-service authentication remain production work.

## Consequences

Operator-supplied SMTP, PayHere Sandbox, approved HTTPS origins, and optional Google OAuth are a separate input gate. A missing provider credential must fail startup for the affected application. Restrict a deployment to workflows whose dependencies and provider checks are verified.

Secret values enter process environment only at startup. Restart affected workloads after a coordinated rotation. Keep access to workloads and diagnostic logs scoped. For rollback remove newly granted read access through Terraform, keep secret containers and versions available, and use the last verified application configuration and launcher digest.
