# Active tasks

Updated 26 December 2026 on `testing`. [Full ledger and original requests](TASKS_ARCHIVE.md) preserves order, acceptance criteria, history and superseded decisions. Append dated evidence to the ledger. [Previous report](reports/queue-2026-12-25.md). A successful source check does not imply installed or production acceptance.

## Production and builds · 25 December 2026

**Production 1.12.0 remains live** at `04d22ec`; rollback `e24b069` is retained. The [deployment report](reports/testing-2026-12-23.md#production-switch) records its signed web/API verification.

**The older 1.12.0 build candidate is incomplete.** [Run 51364722367](https://github.com/Xarber/xcenter-id/actions/runs/51364722367) at `1e34172` ended failed on attempt 3: its iOS device job was cancelled and the release candidate/signing jobs were skipped. Do not cut over from it. Its successful platform artifacts do not contain the newer `testing` changes.

**AUTHN-364 · Release 1.13.0 / build 67 · In Progress.** [PR #21](https://github.com/Xarber/xcenter-id/pull/21) merged the permission fixtures and release source into main as `c119b53`. [Run 51385776380](https://github.com/Xarber/xcenter-id/actions/runs/51385776380) attempt 5 failed after GitHub cancelled the iOS simulator job for runner capacity. The successful device and other builds are not a signed candidate. Retry only the failed jobs after the build gate. Preserve exact revision and attempt provenance, pair with production and verify all stages before publishing. See [retry procedure](RELEASES.md#partial-build-retries).

## Work in progress

See the [25 December queue review](reports/queue-2026-12-25.md) for appliance recovery, source verification, limits and remaining acceptance checks. New testing commits are separate from the pending main release.

| ID | State and evidence | Next action |
| --- | --- | --- |
| AUTHN-178 / 348 | In Progress · [Inventory](reports/ADP_DATA_INVENTORY.md), [design](ADVANCED_DATA_PROTECTION.md). `6b7372b` adds scoped broker, recovery and migration checks. `a2b491a`, `9dc2fbd` and `5907b61` protect labels, handoffs and authorization lookups. Isolated production-copy rehearsals verified. | Review remaining at-rest fields, finish device custody and recovery evidence. Keep production ADP gated pending independent review. |
| AUTHN-317 / 343–346 / 353 | In Progress · [Offline](reports/AUTHN-346.md), [translations](reports/TRANSLATION_AUDIT.md). `38f54b5` and `2fa24a8` verified Chrome restart, isolation, reconnect, saved previews, offline edit replay and static screen localization. | Verify dynamic messages and installed navigation, download progress, artwork, offline account separation and secure-content exclusion. |
| AUTHN-335–339 / 348 / 359 | Implemented · Interactive previews and editable copies. Legacy notes recovered in `feb85e5` and verified with LibreOffice. `6fe1f14` checks GLB rendering and manipulation in Chrome online and offline. | Verify touch gestures, landscape, media controls, sharing and native layouts on installed clients. |
| AUTHN-342 / 354–356 / 358 | Implemented · [DAV](DAV.md). Incremental sync in 3926a8d, recurring views in 18b7478. 85a3ede adds all-day and repeating event editing, notes, searchable contact details and friend links. API and responsive Chrome checks passed. | Verify keyboard, date pickers, accessibility, linked contacts and third-party DAV interoperability on installed clients. |
| AUTHN-350 / 353 / 357 | Implemented · [Tracked items](TRACKED_ITEMS.md). 486f3bc, 48bec74 and 47a92ef connect one shared map to photo pins, compact details and confirmed removal. Browser and API checks passed. | Verify installed maps, granular grants, sharing, push and scheduled alerts. Assess consent-based device integration separately. Never export pairing credentials. |
| AUTHN-340 / 348 / 352 | In Progress · [Release procedure](RELEASES.md). e5f302b preview receipts verified. Production 04d22ec differs from desktop feed b9bb02d. Both previously tested device runtimes returned 204. 80b1249 fixes provenance on future retries. | Recheck channel compatibility and staging. Validate exact live desktop and mobile activation, rejection and rollback with matching release assets. No blind partial retry of 50545400351. |
| AUTHN-348 / 353 | Implemented · [Domains](SERVICE_DOMAINS.md), one-line release summaries e8f63e0. Domain rehearsal, mail routing and Chrome model/fallback checks passed. | Check installed local models. Keep current domains and sandbox policy. |
| AUTHN-361 | Implemented · 1f90d72. Old 1.11.0 worker reproduced. The updated installer passed two-tab upgrade, draft preservation and offline navigation in Chrome. | Verify Settings, installed Safari and next matching signed web deployment. |
| AUTHN-362 | Implemented · a1f30d7 and SDK 6f84257. Tracked-item grants moved into Permissions. Server, SDK, dashboard checks and responsive Chrome toggles passed. | Check installed native switches, offline read-only state and deployed consent. |
| AUTHN-363 | Implemented · [Contacts and Calendar](DAV.md#contacts), d268983, 20f99c7, 6efcbb7 and SDK 4ca272b. Compact list → card → Edit, labelled fields, photos and event details. Hosted round trips and responsive Chrome checks passed. | Verify native stack gestures, photo picker, display alarms and external Apple client sync on an installed build. |
| AUTHN-364 | In Progress · 1.13.0 / build 67, `c119b53`. [Staging](reports/queue-2026-12-25.md#26-december--retry-readiness), `563f77b`, `074c9e4`. Signed web screens and isolated API checks passed. | Retry the cancelled simulator job. Require exact main signing and candidate validation before any cutover. |

## Queued fixes

- **AUTHN-365 · In Progress · iPhone CalDAV stays inactive.** The account validates with no enable control or calendar group. `6e0b926` fixes discovery and exposes a writable default calendar even when empty. All 18 focused checks passed. On production `04d22ec` the authorized temporary trace recorded the operator probes but no corresponding phone request during the refresh. Original site configuration restored. Check initial setup, default calendar discovery and two-way event sync on an iPhone after deploying the fix. Cause on the phone remains unverified.

- **AUTHN-366 · In Progress · Capacity and performance.** [Tests and results](reports/capacity-2026-12-26.md). All 17 synthetic budgets passed. Through `ec0f0b6` seek latency dropped and both 32-image bursts succeeded. Local mixed p95 fell from 2,898 to 35 ms at 32 concurrent requests. Session, admin and expiry tests passed. Check dashboard rendering, file and memory limits and remaining resource hotspots. Production sizing requires an isolated matching host. Never stress the public service.

## Other acceptance dependencies

- **AUTHN-004–005 / 311–316 / 333 / 341 · In Progress.** Portal, distribution, SDK, signing and deployment checks depend on verified artifacts and release readiness. Check matching source, supported installation paths, icon modes, screenshots, handshakes and rollback. Pair every desktop or mobile build with same-revision production. No release from testing.
- **AUTHN-071 / 100 / 221 / 230 · Blocked.** Follow up on historical data removal with GitHub, Spark reconnect on an installed client, and native Finder service entitlements and installation. Existing WebDAV support does not establish File Provider acceptance.
- **AUTHN-155–158 / 161–165 / 168 · Implemented.** API and browser evidence in the ledger. Verify device passkey removal, QR, delegated controls, uploads, paging, admin search, container rows and peer media across installed clients. AUTHN-159–160 and 166–167 have recorded web/API verification.
- **AUTHN-318–325 / 328 / 330 / 332 / 334 / 347 · Implemented.** Check actual Finder writes, named library import with bytes and favorites, first-frame system artwork, writable grants and playback controls on installed versions. User confirmed 326, 327, 329, 331, Notes keyboard and multi-file sharing.
- **AUTHN-351 · Deferred by user.** Future consensual location sharing with optional source, timestamps, hiding and bookmarks.
- **AUTHN-349 · Verified by user.** Desktop height and centering.
- **AUTHN-360 · Verified on testing.** 779464d resolved four dependency paths. Clean installs and three npm audits passed. 96ad6da also addressed a new plist advisory. All three source jobs passed in 50897287969. 3e9da35 addresses subsequent mail DOM and Koa findings. All three audits passed again. On 23 December the GitHub default branch reported zero open Dependabot alerts after promotion.
