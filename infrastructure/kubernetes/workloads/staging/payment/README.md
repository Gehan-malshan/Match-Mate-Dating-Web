# Payment staging deployment source

Reserved for the independently deployed `payment-service` image. Database owner: `matchmate_payment`. No workload manifest or Argo CD Application is registered here yet.

PayHere initiation, verified callbacks, reconciliation, and Booking facts. Keep provider secrets private; require public HTTPS callback controls and sandbox evidence before enabling online events.

Before registration, satisfy the shared [workload gate](../README.md), verify the [service README](../../../../../services/payment-service/README.md), and record rollout and rollback in a focused PR. Do not put secrets or credentials in this directory.
