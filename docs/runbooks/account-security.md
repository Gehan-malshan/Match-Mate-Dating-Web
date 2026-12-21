# Account security operations

## Current username/password journey (ADR-0021)

1. Run `docker compose up --build -d` and check that `account-migrate` completed version 3 before opening the frontend with `bun run dev`.
2. On `/register`, choose a private username and password (at least 12 characters), provide adult DOB, nickname, and current consent. No email or verification link is requested. The profile starts private and pending approval.
3. On `/login`, use the username and password. The privately provisioned administrator uses username `admin` and the password stored in the operator's secret manager; Account-issued roles route them to `/admin`. There is no authenticator-code field or MFA check. Existing legacy members may enter their email in the username field during migration.
4. Google registration, email recovery for username-only accounts, and online payments remain unavailable. The owner chose no username-account recovery for the initial release. Tell members who lose access to contact support, but support must not reset credentials based on a claimed username. Any later recovery method needs a separately approved identity-check procedure.

Staging rollout: migration 3 and the Account/gateway images have been promoted. Gateway registration and the staged publisher's `VITE_REGISTRATION_ENABLED=true` enable username/password signup on the public website. Keep the previous schema expanded for rollback; migration 3 down is unsafe after email-free accounts exist. Account `ALLOWED_ORIGINS` and gateway `GRAPHQL_ALLOWED_ORIGINS` must both include the exact public web origin, or browser refresh, logout, and account deletion can return `ORIGIN_NOT_ALLOWED`. If a new frontend release must be paused, revert the publisher flag and publish a new frontend artifact; gate GraphQL registration separately if writes must also stop.

The additional Vercel Production frontend needs its own build variables and same-origin `/graphql` rewrite. Its exact origin is approved in both runtime allowlists; Preview origins are not. See [Vercel staging registration](vercel-staging.md). A working CloudFront registration page does not imply a Vercel build has the same environment variables.

The email-verification and TOTP procedures below are **historical** for existing email-linked accounts and are not required for the current username signup or admin login.

## Local setup

1. Copy `.env.example` to ignored root `.env`. Set `NOTIFICATION_PROVIDER=smtp`, verified SMTP settings, `SECURITY_MAIL_TOKEN`, and `SECURITY_PUBLIC_URL=http://localhost:5173` to test real security email. Keep `INTERNAL_SERVICE_TOKEN` separate.
2. Run `docker compose up --build -d` and inspect `account-migrate` and `notification-migrate` for exit code 0. Start the web with `bun run dev`.
3. For the current journey use the username flow above. Historical email-linked accounts may still consume pre-existing verification/recovery links when the email-delivery gateway flag is enabled.
4. Username-only accounts do not have self-service recovery. Preserve the legacy reset path only for verified email-linked accounts.

## Administrator TOTP

1. Generate a 32-byte random key and store its base64 value as `ADMIN_MFA_ENCRYPTION_KEY` in a secret manager. For local testing, generate it in PowerShell with `$bytes = New-Object byte[] 32; [System.Security.Cryptography.RandomNumberGenerator]::Fill($bytes); [Convert]::ToBase64String($bytes)` and copy the output to ignored root `.env`. Give the same value to Account API and one-time CLI. Do not place the real value in Git or shell history.
2. Apply Account migration 2. The migration revokes existing administrator refresh sessions and increments their token versions.
3. After `docker compose up --build -d`, run `docker compose run --rm --entrypoint /account-admin-mfa account-api enroll admin@example.test`. Add the printed secret to the administrator's authenticator app. Protect the terminal output.
4. Run `docker compose run --rm --entrypoint /account-admin-mfa account-api confirm admin@example.test 123456` using the current app code. The just-used code cannot be reused; wait for the next 30-second code to sign in.
5. These commands are retained for historical data only. The current runtime does not enable TOTP enforcement and the login page has no authenticator field. Google sign-in denies administrators.

## JWT signing-key rotation

Provide a new `JWT_PRIVATE_KEY_PEM` and distinct `JWT_KEY_ID`; add the old key ID and public PEM in `JWT_PREVIOUS_PUBLIC_KEYS_JSON`. Roll out Account while both JWKs are published. Wait beyond the access-token TTL plus verifier cache time before removing the old public key. Keep private keys in a secret manager. Refresh sessions continue to rotate independently.

## Remaining production gates

Repeat migration 3 and username registration/login component tests in CI. Run a real browser signup/admin journey after staged promotion, JWT rotation tests, and edge/WAF abuse tests. The initial username-only release has no password recovery; verify support cannot issue an unaudited reset. The owner chose prompt deletion/anonymization of nonessential cross-service records, but exact retention periods, legal holds, backup restoration handling, and owner-service workflows still need approval before claiming production readiness.
