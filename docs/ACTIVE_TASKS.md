# Active tasks

Updated 23 December 2026 on `testing`. [Full ledger and original requests](TASKS_ARCHIVE.md) preserves order, acceptance criteria, history and superseded decisions. Append dated evidence to the ledger. [Current report](reports/testing-2026-12-23.md). A successful source check does not imply installed or production acceptance.

## Production and builds · 23 December 2026

**Verified web and API.** The appliance switched to 1.12.0 (`04d22ec`) at 09:31 UTC. The previous revision `e24b069` is available for rollback. The [deployment report](reports/testing-2026-12-23.md#production-switch) includes signed export, service and browser checks, including the cold-install fix in `ad36230`.

**Build 66 · In Progress.** All eight platform jobs passed in [attempt 3](https://github.com/Xarber/xcenter-id/actions/runs/51287292345/attempts/3). Mobile signing rejected a copied Android job. The corrected verifier passed all four actual receipts locally. Check the replacement main workflow, remote certificate verification, signed candidate and matching deployment. See [retry procedure](RELEASES.md#partial-build-retries).

## Work in progress

The current dashboard, permission, calendar and contact changes are on testing. The existing build monitor handles the earlier main candidate. Keep the two revisions distinct until a new coordinated release. The older data and viewer work remains below.

| ID | State and evidence | Next action |
| --- | --- | --- |
| AUTHN-178 / 348 | In Progress · [Encryption inventory](reports/ADP_DATA_INVENTORY.md), [protection design](ADVANCED_DATA_PROTECTION.md). 8b27ac5 verifies restored snapshot bytes. f43e537 encrypts more labels and stages old profiles. 7f0f712 passed an isolated two-process Chrome enrollment and temporary access round trip. | Finish client custody, enrollment, recovery, migration and broker integration. Reconcile remaining at-rest fields. Production ADP depends on independent review and device recovery proof. No destructive migration. |
| AUTHN-317 / 343–346 / 353 | In Progress · [Offline evidence](reports/AUTHN-346.md). 41e51c7 binds drafts to their source and d79ced1 restores offline audio. | Large saved previews and same-owner outbox renewal passed in e90ecd1 and 9e14c92. Check navigation, account isolation and translation coverage. Verify installed reconnect, persistent download icons, progress and artwork. Exclude secure contents. |
| AUTHN-335–339 / 348 / 359 | In Progress · Interactive previews in 48f35e6, DOCX/ODT in 2556a80 and c5d92ef. | 957f772 improved slide layouts and thumbnails. Office copy editing passed a Chrome offline test and API round trips. caaff2f restored slide exports, added legacy layout and number formatting. Resolve the legacy notes discrepancy and check model rendering. Check gestures, layouts, audio, share targets and landscape on real clients. |
| AUTHN-342 / 354–356 / 358 | Implemented · [DAV](DAV.md). Incremental sync in 3926a8d, recurring views in 18b7478. 85a3ede adds all-day and repeating event editing, notes, searchable contact details and friend links. API and responsive Chrome checks passed. | Verify keyboard, date pickers, accessibility, linked contacts and third-party DAV interoperability on installed clients. |
| AUTHN-350 / 353 / 357 | Implemented · [Tracked items](TRACKED_ITEMS.md). 486f3bc, 48bec74 and 47a92ef connect one shared map to photo pins, compact details and confirmed removal. Browser and API checks passed. | Verify installed maps, granular grants, sharing, push and scheduled alerts. Assess consent-based device integration separately. Never export pairing credentials. |
| AUTHN-340 / 348 / 352 | In Progress · [Release procedure](RELEASES.md). e5f302b preview receipts verified. Production 04d22ec differs from desktop feed b9bb02d. Both previously tested device runtimes returned 204. 80b1249 fixes provenance on future retries. | Recheck channel compatibility and staging. Validate exact live desktop and mobile activation, rejection and rollback with matching release assets. No blind partial retry of 50545400351. |
| AUTHN-348 / 353 | Implemented · [Domains](SERVICE_DOMAINS.md), one-line release summaries e8f63e0. | Exercise isolated origin migration, existing mail aliases and installed local model fallback. Keep current domains and sandbox policy. |
| AUTHN-361 | Implemented · 1f90d72. Old 1.11.0 worker reproduced. The updated installer passed two-tab upgrade, draft preservation and offline navigation in Chrome. | Verify Settings, installed Safari and next matching signed web deployment. |
| AUTHN-362 | Implemented · a1f30d7 and SDK 6f84257. Tracked-item grants moved into Permissions. Server, SDK, dashboard checks and responsive Chrome toggles passed. | Check installed native switches, offline read-only state and deployed consent. |
| AUTHN-363 | Implemented · [Contacts and Calendar](DAV.md#contacts), d268983, 20f99c7, 6efcbb7 and SDK 4ca272b. Compact list → card → Edit, labelled fields, photos and event details. Hosted round trips and responsive Chrome checks passed. | Verify native stack gestures, photo picker, display alarms and external Apple client sync on an installed build. |

## Other acceptance dependencies

- **AUTHN-004–005 / 311–316 / 333 / 341 · In Progress.** Portal, distribution, SDK, signing and deployment checks depend on verified artifacts and release readiness. Check matching source, supported installation paths, icon modes, screenshots, handshakes and rollback. Pair every desktop or mobile build with same-revision production. No release from testing.
- **AUTHN-071 / 100 / 221 / 230 · Blocked.** Follow up on historical data removal with GitHub, Spark reconnect on an installed client, and native Finder service entitlements and installation. Existing WebDAV support does not establish File Provider acceptance.
- **AUTHN-155–158 / 161–165 / 168 · Implemented.** API and browser evidence in the ledger. Verify device passkey removal, QR, delegated controls, uploads, paging, admin search, container rows and peer media across installed clients. AUTHN-159–160 and 166–167 have recorded web/API verification.
- **AUTHN-318–325 / 328 / 330 / 332 / 334 / 347 · Implemented.** Check actual Finder writes, named library import with bytes and favorites, first-frame system artwork, writable grants and playback controls on installed versions. User confirmed 326, 327, 329, 331, Notes keyboard and multi-file sharing.
- **AUTHN-351 · Deferred by user.** Future consensual location sharing with optional source, timestamps, hiding and bookmarks.
- **AUTHN-349 · Verified by user.** Desktop height and centering.
- **AUTHN-360 · Verified on testing.** 779464d resolved four dependency paths. Clean installs and three npm audits passed. 96ad6da also addressed a new plist advisory. All three source jobs passed in 50897287969. 3e9da35 addresses subsequent mail DOM and Koa findings. All three audits passed again. On 23 December the GitHub default branch reported zero open Dependabot alerts after promotion.
