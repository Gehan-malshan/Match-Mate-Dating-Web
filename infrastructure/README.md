# Infrastructure

This directory contains local Compose definitions and Terraform for the applied AWS staging VPC, ECR registry, Jenkins controller, and EKS foundation. The EKS cluster has two private managed workers across zones and same-zone NAT egress; no MatchMate application services are deployed on it yet. See [Terraform](terraform/README.md), the [EKS runbook](../docs/runbooks/eks-staging.md), and the [Jenkins runbook](../docs/runbooks/jenkins-single-host.md). Secrets and environment credentials must never be committed.

