# Infrastructure

The [disposable staging procedure](../docs/runbooks/disposable-staging.md) retires billable workloads and replaces all training data on restart. It is separate from the data-preserving Spot rebuild.

For a reviewer-oriented overview with runtime and release diagrams, read the [deployment walkthrough](../docs/deployment/README.md).

The current deployment is a non-HA Spot rebuild. Follow [the rebuild runbook](../docs/runbooks/spot-rebuild.md) for release evidence, access, rollback and remaining provider/MFA gates.

This directory contains Compose, Terraform and GitOps sources for the VPC, ECR, Spot Jenkins, one private managed Spot EKS worker, one NAT, Single-AZ RDS and private CloudFront/S3/ALB edge. Account, Moderation, Event, Booking, Matchmaking and GraphQL run alongside RabbitMQ and Prometheus/Grafana. Payment and SMTP-dependent Notification remain undeployed by owner choice. See [Terraform](terraform/README.md), [Kubernetes](kubernetes/README.md) and the current rebuild runbook. Secrets and owner profile inputs must never be committed.

