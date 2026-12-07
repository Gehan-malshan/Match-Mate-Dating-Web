# Account/Profile staging deployment source

Reserved for the independently deployed `account-service` image. Database owner: `matchmate_account`. No workload manifest or Argo CD Application is registered here yet.

Identity, sessions, verified profiles, and private preferences. Plan secure JWT keys, Notification security-mail route, and authoritative Moderation checks before runtime rollout.

Before registration, satisfy the shared [workload gate](../README.md), verify the [service README](../../../../../services/account-service/README.md), and record rollout and rollback in a focused PR. Do not put secrets or credentials in this directory.
