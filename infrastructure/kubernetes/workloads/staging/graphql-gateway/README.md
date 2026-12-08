# GraphQL gateway staging deployment source

This slice defines a private `graphql-api` Service and Deployment, namespace, ServiceAccount, network policy, and nonsecret upstream configuration. The gateway has no database or runtime CSI credential. See the [slice runbook](../../../../../docs/runbooks/staging-workload-rollout.md).

Browser-facing BFF over owner REST APIs. Require private service routing, role/object authorization, request bounds, CORS/rate limits, and approved public HTTPS ingress.

Before registration, satisfy the shared [workload gate](../README.md), verify the [service README](../../../../../services/graphql-gateway/README.md), and record rollout and rollback in a focused PR. Do not put secrets or credentials in this directory.
