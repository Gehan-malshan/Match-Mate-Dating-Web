# End-to-End Tests

After `bun run build:web`, run `bunx playwright test tests/e2e/browser/parked-preview.spec.ts` to verify the original mobile homepage, carousel, event search and details, sample profiles and disabled forms during a simulated API failure. All requests are intercepted.

Critical journeys will cover registration, profile setup, event discovery, booking, PayHere confirmation, matching, participant responses, and moderation.

## Implemented Event browser journey

The free venue case creates an isolated zero-price event with a short practice notice. A new member books on a phone-sized screen, sees no payment due, and reopens the confirmation without creating another reservation. The paid venue case separately checks collection and check-in.

The default future schedule produces a disabled **Open registration** button with an accessible, venue-local explanation. The venue booking journey sets a past opening time and verifies that the button is enabled before the administrator clicks it.

`browser/event-administration.spec.ts` uses Playwright Chromium against the real local GraphQL gateway and service stack. It signs in with a development administrator, creates a uniquely named draft with a fictional image, completes the publication review, publishes, cancels, deletes/restores, and opens the event-scoped registration ledger.

The test interrupts one photo upload after the draft is saved. Retrying must update the same draft and issue only one create mutation. After publication, the browser case confirms the event appears in member discovery and its public media route serves the attached JPEG. Drafts remain private; saving an image alone does not publish an event.

A 320px browser case opens and dismisses the guest menu by keyboard and checks reflow on the main public routes. The member case changes profile sections and checks that an unsaved introduction is preserved. The mobile booking case starts from a public event, follows signup and login, and verifies the return to that event. The same suite also creates a separate fictional member and venue-only event, opens registration, reserves a confirmed seat through the member browser, and verifies that staff must record venue collection before check-in. The booking remains a confirmed seat even while payment is due. This is a local Compose test; it does not create public events or members in AWS staging.

Start Docker Desktop and the backend, then run:

```powershell
docker compose up --build -d
bun run test:e2e:install
bun run test:e2e:event
```

The tests create uniquely named fictional events and members. They never use real people, venue details, or production credentials. On CI, traces, screenshots, and video are retained only when a test fails.

For a quick local run with an already installed Chromium-based browser, set `PLAYWRIGHT_CHROME_PATH` to its executable path. CI leaves this unset and installs Playwright's pinned Chromium build for reproducibility.
