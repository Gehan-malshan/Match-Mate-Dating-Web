# ADR-0021: Username registration and password-only administrator sign-in

Status: Accepted (owner direction, 2026-12-22)

## Context

Public registration was closed because email verification delivery was deferred. Account signup required email; the staged administrator required TOTP. The owner requires public username/password signup without email and private administrator username/password sign-in. Google registration remains paused.

## Decision

- Account stores a unique, normalized, private username. New public registration requires username, password, adult date of birth, nickname, and current consent. Email signup is rejected. Profiles remain private and pending until normal visibility/moderation actions occur.
- New username-only accounts have no email and `verification_state=NOT_REQUIRED`. This means **email verification was not performed**; it is not identity verification or profile approval. Legacy email accounts and verification/recovery records remain readable. Login accepts legacy email during transition; the frontend uses a username field. The oldest administrator is backfilled to `admin`; other accounts receive stable generated `user_<uuid>` usernames. Original passwords remain valid.
- The initial administrator is created only by the audited private bootstrap command, with a strong operator-held password and `admin` username. Public registration rejects operator names. The Account runtime does not enforce historical TOTP; Google sign-in is denied for administrators. Short-lived tokens, rotating refresh sessions, role and moderation checks, login limits, and audit records remain.
- The owner selected no password recovery for email-free accounts in the initial venue-payment release. The web offers no self-service reset for them and directs members to contact support; support must not reset a password from a claimed username alone. Any future recovery mechanism requires a separate identity-check decision. Legacy email recovery remains behind the email-delivery gateway flag.
- Email delivery, online payments, and Google registration remain paused in staging. Existing verified email-linked members may still use Google sign-in.

## Compatibility and rollout

Migration 3 adds and backfills usernames and allows null email. Run it before the new Account API, gateway, or frontend is exposed. GraphQL and REST fields are additive; registration semantics change, so keep the gateway gate closed during rollout. Promote Account and gateway images, smoke-test username signup/sign-in and administrator password sign-in, then enable gateway and frontend registration switches. Roll back the switches first. Once email-free accounts exist, do not run the down migration; preserve the expanded schema and apply a forward fix.

## Consequences

This removes an account ownership proof and administrator second factor. Password compromise has greater impact. Protect the bootstrap secret, alert on admin sign-ins, use edge login limits, and review privileges. A member who loses a username-only password cannot recover that account during the initial release. Support must explain this limitation without offering an unapproved reset.
