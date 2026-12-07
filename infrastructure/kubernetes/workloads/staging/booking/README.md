# Booking staging deployment source

Reserved for the independently deployed `booking-service` image. Database owner: `matchmate_booking`. No workload manifest or Argo CD Application is registered here yet.

Seat capacity, venue collection, and check-in. Plan Event policy reads, Account and Moderation checks, Payment completion consumption, idempotency, and last-seat concurrency evidence.

Before registration, satisfy the shared [workload gate](../README.md), verify the [service README](../../../../../services/booking-service/README.md), and record rollout and rollback in a focused PR. Do not put secrets or credentials in this directory.
