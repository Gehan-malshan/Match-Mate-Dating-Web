# GraphQL gateway staging deployment source

Reserved for the independently deployed `graphql-gateway` image. Database owner: `none`. No workload manifest or Argo CD Application is registered here yet.

Browser-facing BFF over owner REST APIs. Require private service routing, role/object authorization, request bounds, CORS/rate limits, and approved public HTTPS ingress.

Before registration, satisfy the shared [workload gate](../README.md), verify the [service README](../../../../../services/graphql-gateway/README.md), and record rollout and rollback in a focused PR. Do not put secrets or credentials in this directory.
