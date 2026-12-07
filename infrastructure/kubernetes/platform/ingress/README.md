# Staging ingress source

Reserved for a separate edge deployment slice. Do not expose the Argo CD UI, RabbitMQ, RDS, or internal service APIs. Before public GraphQL traffic, provision the AWS Load Balancer Controller with scoped IAM, approved DNS and HTTPS certificate, gateway rate limits/WAF, CORS, and smoke tests. The frontend is deployed independently (currently Vercel); its GraphQL URL must use the approved HTTPS endpoint. See [architecture](../../../../docs/architecture/README.md).
