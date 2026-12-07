# Event staging deployment source

Reserved for the independently deployed `event-service` image. Database owner: `matchmate_event`. No workload manifest or Argo CD Application is registered here yet.

Event catalog, images, publication, and payment choice. Plan Account JWT verification, Booking registration reads, image persistence/backup, and publication safety gates.

Before registration, satisfy the shared [workload gate](../README.md), verify the [service README](../../../../../services/event-service/README.md), and record rollout and rollback in a focused PR. Do not put secrets or credentials in this directory.
