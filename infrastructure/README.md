# Infrastructure

The current work is a non-HA Spot rebuild. Follow [the rebuild runbook](../docs/runbooks/spot-rebuild.md). Historical retained/deployed descriptions below do not establish current resource health.

This directory contains local Compose definitions and Terraform for the AWS staging VPC, ECR registry, Jenkins controller, EKS foundation, and private Single-AZ RDS PostgreSQL. The EKS cluster has two private managed workers across zones and same-zone NAT egress; no MatchMate application services are deployed on it yet. See [Terraform](terraform/README.md), the [EKS runbook](../docs/runbooks/eks-staging.md), the [RDS runbook](../docs/runbooks/rds-staging.md), and the [Jenkins runbook](../docs/runbooks/jenkins-single-host.md). Secrets and environment credentials must never be committed.

