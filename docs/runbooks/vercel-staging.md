# Vercel staging frontend registration

The Vercel project `match-mate-dating-web` hosts an additional frontend for the same staged backend as CloudFront. See [ADR-0022](../adr/0022-vercel-staging-same-origin-gateway.md). Only the Production Vercel domain is an approved Account and GraphQL origin. Do not put backend credentials or tokens into `VITE_*` variables: Vite embeds their values in public JavaScript.

## Production build settings

In Vercel Project Settings → Environment Variables, set these for **Production only**:

| Variable | Value |
|---|---|
| `VITE_GRAPHQL_API_URL` | `/graphql` |
| `VITE_REGISTRATION_ENABLED` | `true` |
| `VITE_EMAIL_DELIVERY_ENABLED` | `false` |
| `VITE_ONLINE_PAYMENTS_ENABLED` | `false` |

Deploy or redeploy `main` after saving variables; existing Vite bundles do not change when an environment variable is edited. Keep the repository root as the Vercel Root Directory, with `bun install --frozen-lockfile`, `bun run build:web`, and `frontend/apps/web/dist` as output. `vercel.json` places API and media rewrites before the SPA fallback. Preview builds intentionally lack the Production signup flag.

## Verification

1. Confirm both Account and GraphQL child Applications are Synced/Healthy and both runtime ConfigMaps list the exact Vercel origin. A ConfigMap update alone does not restart a pod; the matching template revision must roll both Deployments.
2. On `https://match-mate-dating-web.vercel.app/register`, confirm the nickname/date-of-birth step appears instead of the unavailable notice. Check the deployed asset has a relative `/graphql` endpoint, not `localhost`.
3. Send a bounded public GraphQL query through `https://match-mate-dating-web.vercel.app/graphql` and confirm a JSON response. Verify GraphQL responses are uncached.
4. With a disposable username and password, register, sign in, refresh, and delete the account through the Vercel origin. Verify a deleted account cannot sign in. Never record the password or access token in logs or a pull request.
5. Verify the CloudFront site still serves the same account journey. Google sign-in and email recovery require separate provider evidence; do not infer they work from username signup.

Rollback: set the Production registration flag to `false` and redeploy the Vercel frontend. If the proxy is faulty, revert the rewrite change. Remove the Vercel origin from GitOps configuration only after the Vercel host stops using the gateway. Do not reverse Account migration 3 after email-free accounts exist.
