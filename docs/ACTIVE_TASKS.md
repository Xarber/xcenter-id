# Active tasks

Updated 26 December 2026 on `testing`. [Full ledger and original requests](TASKS_ARCHIVE.md) preserves order, acceptance criteria, history and superseded decisions. Append dated evidence to the ledger. [Previous report](reports/queue-2026-12-25.md). A successful source check does not imply installed or production acceptance.

## Production and builds · 26 December 2026

**Production 1.14.0 is live** at `f58f83c`. Web, API, desktop OTA and all four mobile runtimes match. The [deployment report](reports/queue-2026-12-25.md#1140-production-and-activation) records the verified switch and rollback `04d22ec`.

**The older 1.12.0 build candidate is incomplete.** [Run 51364722367](https://github.com/Xarber/xcenter-id/actions/runs/51364722367) at `1e34172` ended failed on attempt 3: its iOS device job was cancelled and the release candidate/signing jobs were skipped. Do not cut over from it. Its successful platform artifacts do not contain the newer `testing` changes.

**AUTHN-364 · Release 1.13.0 / build 67 · Failed.** [PR #21](https://github.com/Xarber/xcenter-id/pull/21) merged as `c119b53`. [Run 51385776380](https://github.com/Xarber/xcenter-id/actions/runs/51385776380) recovered the simulator on attempt 6. All installer producers succeeded. The job-history query returned 502 before signing on attempts 6 and 7. The corrected [pagination](RELEASES.md#retrieving-job-history-for-a-partial-retry) in `fa9e307` requires a new release revision. No partial cutover or installer publication.

**AUTHN-364 · Replacement 1.14.0 / build 68 · Verified build and deployment.** [PR 22](https://github.com/Xarber/xcenter-id/pull/22), [workflow attempt 2](https://github.com/Xarber/xcenter-id/actions/runs/51909015574), [preflight](https://github.com/Xarber/xcenter-id/actions/runs/51912960396) passed. Keep distribution and real client acceptance separate.

## Work in progress

See the [25 December queue review](reports/queue-2026-12-25.md) for appliance recovery, source verification, limits and remaining acceptance checks. New testing commits are separate from the deployed 1.14.0 release.

| ID | State and evidence | Next action |
| --- | --- | --- |
| AUTHN-178 / 348 | In Progress · [Inventory](reports/ADP_DATA_INVENTORY.md), [design](ADVANCED_DATA_PROTECTION.md). Scoped broker `6b7372b`, native pairing `28fcb2d`, device history `00d6da9`. At-rest labels, addresses and lookups `a2b491a`, `9dc2fbd`, `5907b61`, `5327f61`, `24f1c0c` and [registry labels](reports/queue-2026-12-25.md#registry-copy-and-readback--authn-178-and-348--26-december) `0d06a89` rehearsed on copies. | [Native screens and approval](reports/queue-2026-12-25.md#device-approval-screens--authn-178-and-348--26-december) `943407c`, `559478d`, `2726dec`, `082682d` passed source checks and three-device fixtures. Verify the separately trusted host, hardware custody and recovery on real devices. Production ADP remains gated pending independent review. |
| AUTHN-317 / 343–346 / 353 | In Progress · [Offline](reports/AUTHN-346.md), [translations](reports/TRANSLATION_AUDIT.md). `38f54b5`, `2fa24a8`, `25a2a50`, `053313d`, `7d0530b` cover Chrome restart, isolation, reconnect, saved previews, offline edit replay, static and known error localization. `ca4f6f3` adds saved mail search and Support on testing. Desktop startup `f9c02d2`, streaming downloads `c49707e`. Batch renewal `ef64b5d`, `56f9f2d`. Offline directory edits and larger snapshots `735866a`, `e18da6c`. [Mail drafts](reports/queue-2026-12-25.md#disconnected-draft-acceptance--authn-346--26-december) `676144d`, `be66fa8`. 233 dashboard and 427 desktop tests, browser offline and reconnect flows passed. | Verify installed navigation, download progress, artwork, offline account separation and secure-content exclusion. |
| AUTHN-335–339 / 348 / 359 | Implemented · Interactive previews and editable copies. Legacy notes recovered in `feb85e5` and verified with LibreOffice. `6fe1f14` checks GLB rendering and manipulation in Chrome online and offline. | Verify touch gestures, landscape, media controls, sharing and native layouts on installed clients. |
| AUTHN-342 / 354–356 / 358 | Implemented · [DAV](DAV.md). Incremental sync in 3926a8d, recurring views in 18b7478. 85a3ede adds all-day and repeating event editing, notes, searchable contact details and friend links. API and responsive Chrome checks passed. | Verify keyboard, date pickers, accessibility, linked contacts and third-party DAV interoperability on installed clients. |
| AUTHN-350 / 353 / 357 | Implemented · [Tracked items](TRACKED_ITEMS.md). 486f3bc, 48bec74 and 47a92ef connect one shared map to photo pins, compact details and confirmed removal. Browser and API checks passed. | Verify installed maps, granular grants, sharing, push and scheduled alerts. Assess consent-based device integration separately. Never export pairing credentials. |
| AUTHN-340 / 348 / 352 | Implemented · [Production activation](reports/queue-2026-12-25.md#1140-production-and-activation). All four runtime manifests, channel isolation, signatures, bytes and installed Mac upgrade from 1.11.0 verified. | Exercise `f9c02d2` in the installed desktop shell with no network. Verify device update and rollback on installed iOS and Android variants. |
| AUTHN-348 / 353 | Implemented · [Domains](SERVICE_DOMAINS.md), one-line release summaries e8f63e0. Domain rehearsal, mail routing and Chrome model/fallback checks passed. | Check installed local models. Keep current domains and sandbox policy. |
| AUTHN-361 | Implemented · 1f90d72. Old 1.11.0 worker reproduced. The updated installer passed two-tab upgrade, draft preservation and offline navigation in Chrome. | Verify Settings, installed Safari and next matching signed web deployment. |
| AUTHN-362 | Implemented · a1f30d7 and SDK 6f84257. Tracked-item grants moved into Permissions. Server, SDK, dashboard checks and responsive Chrome toggles passed. | Check installed native switches, offline read-only state and deployed consent. |
| AUTHN-363 | Implemented · [Contacts and Calendar](DAV.md#contacts), d268983, 20f99c7, 6efcbb7 and SDK 4ca272b. Compact list → card → Edit, labelled fields, photos and event details. Hosted round trips, offline edits `e18da6c` and responsive Chrome checks passed. | Verify native stack gestures, photo picker, display alarms and external Apple client sync on an installed build. |
| AUTHN-364 | Verified · 1.14.0 build 68, 9 installers, canonical export and public web/API release. Verified backup restore and prior deployment. | Distribution evidence and installed mobile trials tracked separately. |

## Queued fixes

- **AUTHN-365 · Verified by user · iPhone CalDAV.** The user confirmed Calendar and Reminders account setup after the 1.14.0 switch. Discovery, writable calendar, preferences and Depth-only sync fixes have 38 focused checks and a macOS Foundation two-way exercise. Phone edits in both directions still need separate confirmation. Reminder objects and UI are AUTHN-367.

- **AUTHN-366 · Verified in isolation · Capacity.** [Results](reports/capacity-2026-12-26.md#final-signed-candidate--f58f83c). Final `f58f83c` passed 27 budgets and 14,400 requests. Linux smoke runs passed 68 constrained cases with zero errors. Mixed p95 improved from 2,898 to 32 ms at concurrency 32. Keep production monitoring separate from isolated capacity estimates.

- **AUTHN-367 · Implemented on testing · Reminders.** Show checkable reminders above a separate Events section on the selected day. Keep both in Calendar. `b72d48a`, `df1bf79`, `5b7e3f3`, SDK `cf6ccea`. [Verification](reports/queue-2026-12-25.md#reminders-in-calendar--authn-367--26-december) covers two-way CalDAV in isolation, desktop and narrow browser editing, keyboard and offline replay. Pair with the next production revision, then verify installed Calendar and Apple Reminders read/write sync.

## Other acceptance dependencies

- **AUTHN-004–005 / 311–316 / 333 / 341 · In Progress.** Portal, distribution, SDK, signing and deployment checks depend on verified artifacts and release readiness. Check matching source, supported installation paths, icon modes, screenshots, handshakes and rollback. Pair every desktop or mobile build with same-revision production. No release from testing.
- **AUTHN-071 / 100 / 221 / 230 · Blocked.** Follow up on historical data removal with GitHub, Spark reconnect on an installed client, and native Finder service entitlements and installation. Existing WebDAV support does not establish File Provider acceptance.
- **AUTHN-155–158 / 161–165 / 168 · Implemented.** API and browser evidence in the ledger. Verify device passkey removal, QR, delegated controls, uploads, paging, admin search, container rows and peer media across installed clients. AUTHN-159–160 and 166–167 have recorded web/API verification.
- **AUTHN-318–325 / 328 / 330 / 332 / 334 / 347 · Implemented.** Check actual Finder writes, named library import with bytes and favorites, first-frame system artwork, writable grants and playback controls on installed versions. User confirmed 326, 327, 329, 331, Notes keyboard and multi-file sharing.
- **AUTHN-351 · Deferred by user.** Future consensual location sharing with optional source, timestamps, hiding and bookmarks.
- **AUTHN-349 · Verified by user.** Desktop height and centering.
- **AUTHN-360 · Verified on testing.** 779464d resolved four dependency paths. Clean installs and three npm audits passed. 96ad6da also addressed a new plist advisory. All three source jobs passed in 50897287969. 3e9da35 addresses subsequent mail DOM and Koa findings. All three audits passed again. On 23 December the GitHub default branch reported zero open Dependabot alerts after promotion.
