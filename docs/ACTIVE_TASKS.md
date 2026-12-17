# Active tasks

[Full ledger and original requests](TASKS_ARCHIVE.md). Append dated progress to the archive when updating this list. All IDs 001–351 occur in the archive. This is a working consolidation. Historical reconciliation is still in progress. Absence here does not establish verification.

## Next implementation batch

- **AUTHN-346 / 317 / 343–345 · In Progress.** [Current evidence](reports/AUTHN-346.md). Start with cached ordinary Files after secure reset timeout, reconnect, account switching and expiry. Never cache secure contents. Finish offline read coverage, refresh indicators, queued upload recovery, avatar caching, translation audit and offline viewer support. User confirmed multi-file sharing and Notes keyboard.
- **AUTHN-348 / 335–339 · In Progress.** Audit all viewer types against the original format requirements, including rendered thumbnails, legacy Office editing, vectors, 3D materials and animation. Verify playback, video artwork and landscape on devices. Reconcile earlier IDs individually against source and later reports, especially 004–005, 071, 100, 155–168, 221 and 230. Keep sandbox disabled.
- **AUTHN-178 / 348 · In Progress.** Inventory server encryption across all data, complete app-held ADP keys, recovery, supported-app gating, migration and tamper tests. Preserve existing ciphertext.
- **AUTHN-348 / 340 · In Progress.** Check mobile and desktop publication, runtime compatibility, promotion, downgrade prevention and real rollback. Live probes recorded in the archive. Activation and rollback still unverified. Validate [domain migration](SERVICE_DOMAINS.md) on isolated fixtures only. Finish local model fallback coverage.

## Implementation awaiting acceptance

- **AUTHN-342 / 348.** bf0d040, SDK 6ce588e. [Hosted DAV](DAV.md), integrated SDK reference, dates, lease host and legacy mail routing. Verify real friend links, grants and Internet Accounts. e8f63e0 adds one-line summaries. Test installed Apple and browser models and fallback.
- **AUTHN-347.** 3939033. Verify renamed archive import on mounted Finder including bytes and favorites.
- **AUTHN-349.** b429428. Verify launch position and 760-point height on multiple displays.
- **AUTHN-350.** 109600b. [Tracked items](TRACKED_ITEMS.md). Verify real consent, sharing, maps, push and scheduled alerts on installed clients.
- **AUTHN-311–316 / 328 / 330 / 332–334 / 341.** Verify Finder writes, playback, reverse grants, SDK integrations, release gates, distribution sources, icon and installed updates. Pair all builds with exact production source. No promotion until ready.
- **AUTHN-351 · Deferred by request.** Future consensual location sharing with optional source device, profile, timestamp, timed hiding and bookmarks.

### 17 December 2026 checkpoint — UADS §0

Paused at 9% five-hour remaining, reset 10:09:11 UTC. Weekly 71% remaining, reset 23 December 19:05:56 UTC. No reset credits. Unsigned testing through 4f054a1. No builds, promotion or deployment. Next inspect source CI on testing, then exercise Files cache after reset timeout, reconnect and account change. Check late writes racing mailbox deletion and sealed snapshot recovery on device. Continue every outstanding group above.

AUTHN-346 e0d358e, e1595d1, abeb0c0 and 4f054a1 add reconnect guards and encrypted native JSON writes with offline mail views. Dashboard TypeScript and 89 tests passed. 0e9e2c3 adds offline delimited sheets and Markdown slides. 26ac640 advances recovery and scoped readers in the ADP pilot only. 990d6fc isolated domain migration passed. 72fd7ca fixes tracked history and alert changes. 9fb63de translates tracking and OTA controls. 260cbfb updates mail authentication dependencies. 9210470 fixes Expo dependency alignment in CI. See archive for limitations.
