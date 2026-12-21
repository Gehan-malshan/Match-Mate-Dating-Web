# Vercel staging frontend through the existing GraphQL gateway

Status: Accepted for the staged Vercel registration path on 2026-12-21.

## Context

The CloudFront website and API share one origin under ADR-0020. The separate Vercel frontend deploys the same React application, but its production build had neither `VITE_REGISTRATION_ENABLED` nor `VITE_GRAPHQL_API_URL`. It therefore showed the paused signup page and would call a visitor's `localhost` for GraphQL. Pointing the Vercel browser directly at CloudFront would put refresh cookies across sites while Account uses `SameSite=Lax`.

## Decision

Keep CloudFront as the only AWS public API ingress. Vercel production builds set `VITE_GRAPHQL_API_URL=/graphql` and `VITE_REGISTRATION_ENABLED=true` in Vercel Project Settings. Ordered Vercel rewrites proxy `/graphql`, published event media, and the existing Google sign-in start route to CloudFront before the SPA catch-all. The browser remains on the Vercel origin for GraphQL and refresh cookies. Add only `https://match-mate-dating-web.vercel.app` to the gateway and Account exact origin allowlists. Preview deployment URLs are not trusted origins and do not receive the Production registration setting.

Vercel is a frontend and reverse proxy, not a new domain service or database owner. Gateway and owner service authorization, consent checks, rate limits, and registration gates remain authoritative. Keep email delivery and online payment flags disabled. Google signup remains unavailable; an existing Google sign-in path still depends on its separately configured provider callbacks.

## Consequences and rollback

The Vercel frontend depends on CloudFront and the same staging backend. A CloudFront outage also affects Vercel data operations. Vercel forwards visitor headers; CloudFront and the gateway must not treat forwarded IP headers as trusted identity. Do not cache GraphQL responses at either edge. Rewrites use a fixed destination; no dynamic user-supplied backend URL. Revert the Vercel production registration variable and redeploy to hide signup, then remove the exact Vercel origin from Account and gateway through a reviewed GitOps change if retiring this host. Existing accounts and migration 3 remain valid.

Alternatives considered: a browser cross-site GraphQL call would complicate refresh cookie transport; redirecting Vercel users to CloudFront would not make the Vercel hosted frontend functional.
