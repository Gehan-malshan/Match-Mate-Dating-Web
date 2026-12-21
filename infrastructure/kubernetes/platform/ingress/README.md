# Staging private web edge

The Spot rebuild uses the Terraform edge module for private S3 hosting, CloudFront HTTPS, a VPC origin and an internal ALB. The ALB targets GraphQL NodePort 30080 on the EKS worker Auto Scaling group. Replacement Spot instances register automatically. The only public endpoint is CloudFront. Jenkins, Argo CD, Grafana, RabbitMQ, RDS and owner APIs remain private.

The gateway Service preserves the ALB source address with externalTrafficPolicy Local. Its network policy permits ALB private-subnet addresses. The worker security group additionally limits NodePort access to the ALB security group. CloudFront forwards API cookies and authorization without caching API responses. HTML is not cached, and frontend routes rewrite to the SPA without changing API errors.

Viewer TLS terminates at CloudFront. The VPC origin uses HTTP inside the private VPC. Custom domain/certificate requirements and PayHere callback routing remain separate configuration because online Payment is excluded from this release.