# GraphQL gateway staging deployment source

The Spot rebuild exposes NodePort 30080 on private worker nodes with externalTrafficPolicy Local. A Terraform-owned private ALB targets the managed worker Auto Scaling group. Its security group alone may reach the NodePort. Gateway NetworkPolicy permits ALB private-subnet source addresses on 8080. CloudFront VPC origin is the public HTTPS entry point. See infrastructure/terraform/modules/edge and ADR-0020. The service is not directly reachable from the public internet.

This slice defines a private `graphql-api` Service and Deployment, namespace, ServiceAccount, network policy, and nonsecret upstream configuration. The gateway has no database or runtime CSI credential. See the [slice runbook](../../../../../docs/runbooks/staging-workload-rollout.md).

Browser-facing BFF over owner REST APIs. Require private service routing, role/object authorization, request bounds, CORS/rate limits, and approved public HTTPS ingress.

Before registration, satisfy the shared [workload gate](../README.md), verify the [service README](../../../../../services/graphql-gateway/README.md), and record rollout and rollback in a focused PR. Do not put secrets or credentials in this directory.
