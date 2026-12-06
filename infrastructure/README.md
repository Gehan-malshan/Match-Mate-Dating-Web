# Infrastructure

This directory contains local Compose definitions and Terraform for the AWS staging VPC, ECR registry, Jenkins controller, EKS foundation, and private Single-AZ RDS PostgreSQL. The EKS cluster has two private managed workers across zones and same-zone NAT egress; no MatchMate application services are deployed on it yet. See [Terraform](terraform/README.md), the [EKS runbook](../docs/runbooks/eks-staging.md), the [RDS runbook](../docs/runbooks/rds-staging.md), and the [Jenkins runbook](../docs/runbooks/jenkins-single-host.md). Secrets and environment credentials must never be committed.

