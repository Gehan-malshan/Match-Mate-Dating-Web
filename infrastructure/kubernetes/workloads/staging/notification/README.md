# Notification staging deployment source

Reserved for the independently deployed `notification-service` image. Database owner: `matchmate_notification`. No workload manifest or Argo CD Application is registered here yet.

Member feed and message delivery from minimum-safe events. Require broker redelivery checks, scoped SMTP credentials, verified sender, and delivery recovery evidence before real email.

Before registration, satisfy the shared [workload gate](../README.md), verify the [service README](../../../../../services/notification-service/README.md), and record rollout and rollback in a focused PR. Do not put secrets or credentials in this directory.
