# Active tasks

[Full ledger and original requests](TASKS_ARCHIVE.md). Append dated progress to the archive when updating this list. All IDs 001–351 occur in the archive. This is a working consolidation. Historical reconciliation is still in progress. Absence here does not establish verification.

## Next implementation batch

- **AUTHN-346 / 317 / 343–345 · In Progress.** [Current evidence](reports/AUTHN-346.md). Start with cached ordinary Files after secure reset timeout, reconnect, account switching and expiry. Never cache secure contents. Finish offline read coverage, refresh indicators, queued upload recovery, avatar caching, translation audit and offline viewer support. User confirmed multi-file sharing and Notes keyboard.
- **AUTHN-348 / 335–339 · In Progress.** Audit all viewer types against the original format requirements, including rendered thumbnails, legacy Office editing, vectors, 3D materials and animation. Verify playback, video artwork and landscape on devices. Reconcile earlier IDs individually against source and later reports, especially 004–005, 071, 100, 155–168, 221 and 230. Keep sandbox disabled.
- **AUTHN-178 / 348 · In Progress.** Inventory server encryption across all data, complete app-held ADP keys, recovery, supported-app gating, migration and tamper tests. Preserve existing ciphertext.
- **AUTHN-348 / 340 · In Progress.** Check mobile and desktop publication, runtime compatibility, promotion, downgrade prevention and real rollback. No live channel verification yet. Validate [domain migration](SERVICE_DOMAINS.md) on isolated fixtures only. Finish local model fallback coverage.

## Implementation awaiting acceptance

- **AUTHN-342 / 348.** bf0d040, SDK 6ce588e. [Hosted DAV](DAV.md), integrated SDK reference, dates, lease host and legacy mail routing. Verify real friend links, grants and Internet Accounts. e8f63e0 adds one-line summaries. Test installed Apple and browser models and fallback.
- **AUTHN-347.** 3939033. Verify renamed archive import on mounted Finder including bytes and favorites.
- **AUTHN-349.** b429428. Verify launch position and 760-point height on multiple displays.
- **AUTHN-350.** 109600b. [Tracked items](TRACKED_ITEMS.md). Verify real consent, sharing, maps, push and scheduled alerts on installed clients.
- **AUTHN-311–316 / 328 / 330 / 332–334 / 341.** Verify Finder writes, playback, reverse grants, SDK integrations, release gates, distribution sources, icon and installed updates. Pair all builds with exact production source. No promotion until ready.
- **AUTHN-351 · Deferred by request.** Future consensual location sharing with optional source device, profile, timestamp, timed hiding and bookmarks.

### 16 December checkpoint — UADS §0

Five-hour window 9% remaining, reset 17 December 00:05:55 UTC. Weekly 86% remaining. Paused new work. AUTHN-346 commit 8b63277 bounds reset even if cancellation is ignored. All three focused tests passed. Next run dashboard TypeScript and full tests, then verify the cached ordinary Files fallback in NativeFileStack during timeout, reconnect and account change. Continue all open batches above. No builds or deployment.
