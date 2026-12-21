# GraphQL gateway staging deployment source

The Spot rebuild exposes NodePort 30080 on private worker nodes with externalTrafficPolicy Local. A Terraform-owned private ALB targets the managed worker Auto Scaling group. Its security group alone may reach the NodePort. Gateway NetworkPolicy permits ALB private-subnet source addresses on 8080. CloudFront VPC origin is the public HTTPS entry point. See infrastructure/terraform/modules/edge and ADR-0020. The service is not directly reachable from the public internet.

This slice defines a private `graphql-api` Service and Deployment, namespace, ServiceAccount, network policy, and nonsecret upstream configuration. The gateway has no database or runtime CSI credential. See the [slice runbook](../../../../../docs/runbooks/staging-workload-rollout.md).

The gateway accepts only the exact CloudFront and Vercel Production browser origins. The Vercel frontend uses a fixed external rewrite to CloudFront `/graphql`, so the browser still calls `/graphql` on its own site. The template `config-revision` rolls the Deployment when the allowlist changes. Preview origins are not approved; see [ADR-0022](../../../../../docs/adr/0022-vercel-staging-same-origin-gateway.md). Roll back the allowlist and template revision together through a reviewed Argo sync.

Browser-facing BFF over owner REST APIs. Require private service routing, role/object authorization, request bounds, CORS/rate limits, and approved public HTTPS ingress.

Before registration, satisfy the shared [workload gate](../README.md), verify the [service README](../../../../../services/graphql-gateway/README.md), and record rollout and rollback in a focused PR. Do not put secrets or credentials in this directory.

The 2026-12-21 rollout promotes the tested gateway image from `main` merge `45a3f056f2a2922a6603696e2d81844c79a62229` (ECR tag `sha-45a3f056f2a2-ec2-b6`) to the pinned digest in `deployment.yaml`. ECR Basic Scanning completed with no reported findings. The previous digest was `sha256:0a436e4714d0e7caf88513ee9fab461ca68774e62ec4dfe5be7ec2689657f688`. The matching staging ConfigMap closes registration, email-link requests and online payments; venue booking and verified-member sign-in remain enabled. After merge, explicitly sync the child Application, wait for one ready replica, and test closed requests plus an allowed public query through CloudFront. If rollout or smoke tests fail, revert the digest to the previous value in a reviewed commit and sync again. No schema or data migration is involved.
