# Administrator UI Source

**Overview → Create new event** opens the editor directly. **Event manager** searches loaded records by name, area and status. Save a private draft, review the photo and safety checks, publish, then open registration separately. The most recently saved card moves to the top. Times are entered in the browser’s local time and displayed in the event time zone.

Check the dates before publishing. **Open registration** stays disabled until the scheduled opening time shown on the published card. At that time the button becomes available without refreshing. An administrator must still select it to accept bookings. If the window ends before anyone opens it, the card shows when it ended and disables the button. The browser checks its clock when returning to the tab. Event Service validates the window again with server time.

On phones the four admin destinations form a two-column menu. **Registrations** keeps eligibility, venue collection and check-in visible together. Expand **Details** for booking and event IDs and the original booking time. **Matchmaking** shows run history, rules, review and publication actions. Backend role, version and eligibility checks remain authoritative.

ADR-0021: the unified login now accepts username/password and routes the privately provisioned `admin` to this portal using the Account-issued role. The Registrations view displays the member's private username where no email exists; this lookup remains admin-only. The older standalone admin login source is not a separate deployment.

The Registrations table lets administrators record cash or external card collection for eligible venue bookings and check in confirmed eligible members. The table shows persisted collection and check-in timestamps after refresh. Collection is a staff record of the booking's immutable price, not a PayHere transaction. Confirmed venue reservations have no cancellation option.

Publishing an event opens a required `event-publication-v1` review. The administrator must confirm image rights, image-content moderation, and the event safety plan. Event Service rejects bypassed or incomplete approvals and retains the approving account, UTC time, and review version. Follow `docs/runbooks/event-publication-safety.md`.

Registration rows now show current `entryEligible` from Booking through GraphQL. A confirmed booking with a safety exclusion appears as **Entry blocked**; staff must refresh before admitting a member. Historical booking and payment records remain visible to authorized administrators.

Event manager has **Delete** for draft/cancelled events (published or open events must first be cancelled). Delete requests confirmation, then archives the record; it is removed from the normal list without erasing bookings. **Show deleted** displays archived cards and **Restore** returns one to the managed list. Restoring a cancelled event does not reopen registration. Event audit history is not stored.

The draft event editor now has an optional event-photo picker and preview. It accepts JPEG/PNG/WebP, compresses to a bounded JPEG, saves the draft, then uploads the image. If image upload fails after saving, retry in the same editor. The retry updates the existing draft using its returned version, then retries upload. You can also reopen the saved draft. Images cannot be replaced after publication. Choose only artwork the project has rights and consent to publish.

After a successful save, the Event manager states whether the photo was attached and directs the administrator to **Publish**. A draft and its photo are private; the member catalogue and public media route expose them only after the required publication review. Opening registration is a later step that allows bookings within the configured registration window.

The event draft editor lets an administrator choose pay at venue, PayHere online, or both. The setting is visible in managed events and becomes immutable after publication under the current draft-only edit API. New drafts default to pay at venue; older events stay online-only until deliberately edited while still drafts.

When the unified staging frontend is built with `VITE_ONLINE_PAYMENTS_ENABLED=false`, online and both choices are disabled in the editor. The GraphQL gateway independently rejects new or updated event inputs without explicit `AT_VENUE` while online payments are closed. Existing online events remain visible for administrative review.

In Event manager, choose **View registrations** on an event card to see the admin-only, paginated booking list with member nickname/email, booking state, payment method, collection, check-in, and amount. Pending, expired, cancelled, and payment-review records remain distinguishable.

The sidebar **Registrations** section is the main ledger across all events. Its event selector narrows the server query to one event, and previous/next load bounded pages. Event cards open this section with their event preselected. The list includes event name, booking reference, creation/confirmation times, payment method, venue collection, and check-in. It does not verify an external card settlement.

This directory contains the existing administrator workspace components and styles. It is no longer a separately deployed or separately started application: `frontend/apps/web/src/routes/AdminPage.tsx` bundles this source into the unified frontend at `/admin`.

Members and administrators share `http://localhost:5173/login`. The Account-issued role directs administrators to `/admin`. The web route guard, GraphQL BFF, Event Service, and Matchmaking Service all enforce administrator access; hiding navigation is never treated as authorization.

Use the unified commands from the repository root:

```powershell
bun run dev
bun run typecheck:web
bun run test:web
bun run build:web
```

Admin API operations share the web application's GraphQL client and `VITE_GRAPHQL_API_URL`, defaulting to `http://localhost:8080/graphql`. This directory intentionally has no Vite entry point, development server, or production build of its own. Do not reintroduce direct browser calls to Account, Event, or Matchmaking service ports.
