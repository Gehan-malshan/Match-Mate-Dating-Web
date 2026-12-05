# Infrastructure

This directory contains local Compose definitions and an AWS Terraform staging network and ECR registry. The network and registry have been applied. A single EC2 Jenkins controller is defined but disabled by default pending Free Plan cost and non-root identity review; see [Terraform](terraform/README.md) and the [controller runbook](../docs/runbooks/jenkins-ec2-controller.md). Secrets and environment credentials must never be committed.

