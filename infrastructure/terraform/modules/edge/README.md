# Private application edge and web hosting

The [staging lifecycle](../../../../docs/runbooks/disposable-staging.md) disables `serve_traffic` to remove API behaviors and detach the origin first. It then disables `provision_origin` to retire the private ALB and attachment while the enabled distribution still serves the private S3 website. Both flags default to true.

This module supplies a private S3 frontend and CloudFront HTTPS address. API requests, cookies and authorization headers pass without caching through a CloudFront VPC origin to a private ALB. There is no public ALB listener or public node address. Traffic from the ALB to the GraphQL NodePort is permitted only through the origin security group. Auto Scaling target registration follows Spot node replacement. The node group uses one worker zone, while the ALB still requires two subnets.

The gateway Service must expose NodePort 30080 with externalTrafficPolicy Local. Its network policy must allow the ALB subnet addresses. Only the API paths declared here reach the API origin. Payment callback routing is omitted because this release skips online payment.

The SPA function rewrites extensionless frontend paths, preserving API and asset error responses. API responses and HTML are not cached. Hashed assets use the optimized managed cache policy. The distribution's AWS hostname provides HTTPS without a custom domain. Custom DNS, certificates and online provider activation remain separate changes.

The public HTTPS connection terminates at CloudFront. The origin connection uses HTTP within the VPC through CloudFront's managed private network interface. Review that trust boundary before using a stricter end-to-end TLS requirement.

S3 versioning preserves old frontend objects for recovery. Deploy assets before index.html and keep earlier hashed assets for rollback. Do not publish credentials or member data in the frontend bucket.
