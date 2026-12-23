# Active tasks

Updated 23 December 2026 on `testing`. [Full ledger and original requests](TASKS_ARCHIVE.md) preserves order, acceptance criteria, history and superseded decisions. Append dated evidence to the ledger. [Current report](reports/testing-2026-12-21.md). A successful source check does not imply installed or production acceptance.

## Usage checkpoint · 23 December 2026

The requested 24-hour pause ended on 22 December. On 23 December at 07:46 UTC, the weekly balance fell to **34% remaining** with a reset on **28 December 2026 at 19:35:08 UTC**, over five days away. UADS §0 requires 35% in this interval. No weekly resets are available. The five-hour reading and reset time were unavailable. Development paused on `testing` with no promotion, build or deployment.

On resumption recheck limits and upstream changes. Continue AUTHN-357 from `486f3bc` by connecting the photo picker and a shared map to the same selection state in `apps/dashboard/src/TrackedItems.tsx`. Finish the compact details and secondary menu, verify the item flows with synthetic fixtures, then complete the Calendar and Contacts review. After implementation, tests and release checks, dispatch matching production deployment and mobile and desktop builds and report dispatch only, per the user's request. The earlier legacy PPT speaker notes follow-up remains below.

## Work in progress

The requested dependency fixes took priority. Older data and viewer gaps precede release work. Group related requests by dependency.

| ID | State and evidence | Next action |
| --- | --- | --- |
| AUTHN-178 / 348 | In Progress · [Encryption inventory](reports/ADP_DATA_INVENTORY.md), [protection design](ADVANCED_DATA_PROTECTION.md). 8b27ac5 verifies restored snapshot bytes. f43e537 encrypts more labels and stages old profiles. 7f0f712 passed an isolated two-process Chrome enrollment and temporary access round trip. | Finish client custody, enrollment, recovery, migration and broker integration. Reconcile remaining at-rest fields. Production ADP depends on independent review and device recovery proof. No destructive migration. |
| AUTHN-317 / 343–346 / 353 | In Progress · [Offline evidence](reports/AUTHN-346.md). 41e51c7 binds drafts to their source and d79ced1 restores offline audio. | Large saved previews and same-owner outbox renewal passed in e90ecd1 and 9e14c92. Check navigation, account isolation and translation coverage. Verify installed reconnect, persistent download icons, progress and artwork. Exclude secure contents. |
| AUTHN-335–339 / 348 / 359 | In Progress · Interactive previews in 48f35e6, DOCX/ODT in 2556a80 and c5d92ef. | 957f772 improved slide layouts and thumbnails. Office copy editing passed a Chrome offline test and API round trips. caaff2f restored slide exports, added legacy layout and number formatting. Resolve the legacy notes discrepancy and check model rendering. Check gestures, layouts, audio, share targets and landscape on real clients. |
| AUTHN-342 / 354–356 / 358 | In Progress · [DAV](DAV.md). Chrome passed directory CRUD and friend linking. 8728e5f and 1f0c642 added asynchronous authentication, immediate revocation, discovery and collection tags. | 3926a8d added incremental sync and 18b7478 added recurring events. Review Calendar and Contacts against the built-in Mail client on web, desktop and mobile. Finish any missing calendar, event, contact and friend-linking workflows as full sidebar mini-apps. Repeat client interoperability and check keyboard, accessibility and linked friends on devices. |
| AUTHN-350 / 353 / 357 | In Progress · [Tracked items](TRACKED_ITEMS.md). Previous Chrome coverage was for the single-item map. | Assess consent-based device integration. Verify installed maps, granular grants, sharing, push and scheduled alerts. Never export pairing credentials. |
| AUTHN-340 / 348 / 352 | In Progress · [Release procedure](RELEASES.md). e5f302b preview receipts verified. Production e24b069 differs from desktop feed b9bb02d. Both tested device runtimes returned 204. 80b1249 fixes provenance on future retries. | Recheck channel compatibility and staging. Validate exact live desktop and mobile activation, rejection and rollback with matching release assets. No blind partial retry of 50545400351. |
| AUTHN-348 / 353 | Implemented · [Domains](SERVICE_DOMAINS.md), one-line release summaries e8f63e0. | Exercise isolated origin migration, existing mail aliases and installed local model fallback. Keep current domains and sandbox policy. |

**AUTHN-357 follow-up · In Progress since 23 December 2026.** Redesign tracked items on web, desktop and mobile around Apple Find My’s map and selection pattern.

- Show one large interactive map shared by all items. Support actual item photos as well as icons on pins. Consider a small badge identifying the app that added each item. Keep items without a known location selectable in the list.
- Selecting a pin or an item in the compact list opens the same detail panel with all its information. Give Sharing its own section alongside the other item sections.
- Keep notifications collapsed to a single switch when off. When enabled, reveal a picker for the existing frequency and duration options instead of a row of buttons.
- Keep primary actions visible and group secondary actions in one menu. Include a discoverable Remove action with confirmation.

Checkpoint `486f3bc` adds owner removal, grouped sharing, compact alert controls and server-side photo storage. Two API tests, seven offline data tests and dashboard type checking passed locally. The map, photo picker, secondary menu and browser, desktop and device verification remain open. No release notes or version bump until the batch is complete.

## Other acceptance dependencies

- **AUTHN-004–005 / 311–316 / 333 / 341 · In Progress.** Portal, distribution, SDK, signing and deployment checks depend on verified artifacts and release readiness. Check matching source, supported installation paths, icon modes, screenshots, handshakes and rollback. Pair every desktop or mobile build with same-revision production. No release from testing.
- **AUTHN-071 / 100 / 221 / 230 · Blocked.** Follow up on historical data removal with GitHub, Spark reconnect on an installed client, and native Finder service entitlements and installation. Existing WebDAV support does not establish File Provider acceptance.
- **AUTHN-155–158 / 161–165 / 168 · Implemented.** API and browser evidence in the ledger. Verify device passkey removal, QR, delegated controls, uploads, paging, admin search, container rows and peer media across installed clients. AUTHN-159–160 and 166–167 have recorded web/API verification.
- **AUTHN-318–325 / 328 / 330 / 332 / 334 / 347 · Implemented.** Check actual Finder writes, named library import with bytes and favorites, first-frame system artwork, writable grants and playback controls on installed versions. User confirmed 326, 327, 329, 331, Notes keyboard and multi-file sharing.
- **AUTHN-351 · Deferred by user.** Future consensual location sharing with optional source, timestamps, hiding and bookmarks.
- **AUTHN-349 · Verified by user.** Desktop height and centering.
- **AUTHN-360 · Verified on testing.** 779464d resolved four dependency paths. Clean installs and three npm audits passed. 96ad6da also addressed a new plist advisory. All three source jobs passed in 50897287969. Confirm alert status on the default branch after ordinary promotion.
