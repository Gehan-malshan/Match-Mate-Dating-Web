# AsyncAPI and RabbitMQ Contracts

ADR-0021: username-only `account.AccountRegistered` uses [version 2](account-registered-v2.yaml) with `verificationState=NOT_REQUIRED`. Consumers must not interpret this as verified email or identity. Notification accepts both old v1 and new v2 for this fact and may create in-app delivery from the account ID; email delivery requires an independently verified address. Other Account facts stay at v1.

Implemented schemas cover Account/Profile, Event, Booking, Matchmaking, Payment, and minimum-safe Moderation enforcement facts. `notification-consumer-v1.yaml` defines Notification's supported bindings and operations-only dead-letter queue. Moderation uses a transactional outbox and publisher-confirmed relay; Account, Booking, Matchmaking, and Notification inbox consumers for its enforcement facts remain required. Matchmaking relay wiring, broader Notification recipients, retry exchanges, and replay tooling remain planned.

This directory contains canonical event schemas. `account-events-v1.yaml` documents implemented Account/Profile facts; broader exchange/consumer contracts remain planned.

## Event rules

- Names are past-tense completed business facts.
- Every message uses the envelope defined in `AGENTS.md` and architecture docs.
- Payloads contain minimum safe facts; never database entities, credentials, tokens, private preferences, full callbacks, evidence, or unnecessary PII.
- Additive optional fields may remain in a major version. Required-field/type/semantic/routing changes require a new major version and migration plan.
- Consumers ignore unknown additive fields, reject unsupported major versions visibly, and deduplicate by event ID.
- Every queue has owner, purpose, binding, retry schedule, DLQ, retention, replay, ordering assumption, concurrency, dashboard, and alert.

## Planned organization

```text
asyncapi/
|-- matchmate-events-v1.yaml
|-- schemas/
|   |-- envelope-v1.yaml
|   `-- <event-name>-v1.yaml
`-- examples/
```

CI must validate schemas/examples, detect incompatibility, and run producer fixtures against consumer expectations. Producer and all consumers must be listed before an event is accepted.
