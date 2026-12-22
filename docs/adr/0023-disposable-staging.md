# ADR 0023 · Disposable AWS staging

**Status** Accepted for the owner-operated training environment. Infrastructure owns the decision. See the [operating procedure](../runbooks/disposable-staging.md).

## Context and options

Keeping RDS and Kubernetes volumes across Spot rebuilds preserves records and incurs storage charges. This environment contains disposable exercises. The owner selected a fresh database each time. Destroying the CloudFront hostname would break the web rewrites and allowed origins. Rebuilding containers alone would change the image digests in the GitOps source.

## Decision

Keep the distribution online with the S3 origin and disconnect the API before retiring the private load balancer. Keep the website content, empty state bucket, registry definitions, network foundation and identity configuration. Keep Terraform state encrypted under the operator's Windows identity outside Git and the account. Retain only the OCI images referenced by GitOps for reuse, checked by content digest. Recreate credentials and apply each owner's migrations. Initialize fictional records from a checked-in public catalog on the empty databases, in separate transactions, before enabling traffic.

The web fallback presents the public catalog without consulting member records, persisting actions or claiming to have booked a seat. Both public deployment hostnames activate it. Deployed staging and ordinary local development retain the existing service authorization, event and API contracts.

## Consequences

This sacrifices database recovery and backend history for lower idle cost. One operator and workstation are required. No real member information may be held in a deployment using this procedure. A credential expiry, missing local state, changed image pin, missing Spot capacity or unavailable upstream artifact can block a rebuild. Standard Terraform deletion protection remains configured. Never transfer this procedure to a production deployment.
