# Active tasks

[Full ledger and original requests](TASKS_ARCHIVE.md). Append dated progress to the archive when updating this list. All IDs 001–351 occur in the archive. This is a working consolidation. Historical reconciliation is still in progress. Absence here does not establish verification.

## Next implementation batch

- **AUTHN-346 / 317 / 343–345 · In Progress.** [Current evidence](reports/AUTHN-346.md). 0e3cc23, bcbce5a, 300c1d9 and 04b7cbb add message invalidation, ordinary folder indexing, saved renditions and read-only sections. Next test slow reconnect and interrupted uploads. Never cache secure contents. Finish offline read coverage, refresh indicators, queued upload recovery, avatar caching, translation audit and offline viewer support. User confirmed multi-file sharing and Notes keyboard.
- **AUTHN-348 / 335–339 · In Progress.** c4a08fb covers a static EPS and DXF subset. Audit all viewer types against the original format requirements, including rendered thumbnails, legacy Office editing, vectors, 3D materials and animation. Verify playback, video artwork and landscape on devices. Reconcile earlier IDs individually against source and later reports, especially 004–005, 071, 100, 155–168, 221 and 230. Keep sandbox disabled.
- **AUTHN-178 / 348 · In Progress.** 017e5bc and 7e239fa cover pairing, recovery and resumable copies in isolation. 2f7ef94 and 15d3b72 cover server metadata and a staging tool. Finish the [encryption inventory and production work](ADVANCED_DATA_PROTECTION.md), including rotation, native key storage and enrollment. Preserve existing ciphertext.
- **AUTHN-348 / 340 · In Progress.** Check mobile and desktop publication, runtime compatibility, promotion, downgrade prevention and real rollback. 395 update tests passed. GitHub has signing environments but lacks production-cutover configuration. Live probes recorded in the archive. Activation and rollback still unverified. Validate [domain migration](SERVICE_DOMAINS.md) on isolated fixtures only. Finish local model fallback coverage.

## Implementation awaiting acceptance

- **AUTHN-342 / 348.** bf0d040, SDK 6ce588e. [Hosted DAV](DAV.md), integrated SDK reference, dates, lease host and legacy mail routing. Verify real friend links, grants and Internet Accounts. e8f63e0 adds one-line summaries. Test installed Apple and browser models and fallback.
- **AUTHN-347.** 3939033. Verify renamed archive import on mounted Finder including bytes and favorites.
- **AUTHN-349.** b429428. Verify launch position and 760-point height on multiple displays.
- **AUTHN-350.** 109600b. [Tracked items](TRACKED_ITEMS.md). Verify real consent, sharing, maps, push and scheduled alerts on installed clients.
- **AUTHN-311–316 / 328 / 330 / 332–334 / 341.** Verify Finder writes, playback, reverse grants, SDK integrations, release gates, distribution sources, icon and installed updates. Pair all builds with exact production source. No promotion until ready.
- **AUTHN-351 · Deferred by request.** Future consensual location sharing with optional source device, profile, timestamp, timed hiding and bookmarks.

### 17 December 2026 continuation

Resumed FIFO work on offline, viewers, protection and updates. Installed Chrome with a temporary profile passed synthetic IndexedDB offline and trusted-key persistence exercises. Dashboard TypeScript and 96 tests passed before the vault additions. The API suite passed 154 with one HEVC skip before staging-tool coverage. Both metadata tests passed including separate snapshot migration with key verification and repeat-run checks. See [offline and viewer evidence](reports/AUTHN-346.md) and [vault limitations](ADVANCED_DATA_PROTECTION.md). The appliance backup timer was active and public revision was 8985936f009db9229cf8d4c96aca6d48d081635d. GitHub production-release assembles candidates. Actual automatic staging, promotion, OTA activation and rollback still need verification and the protected cutover route. No production migration, deployment or application build in this batch.

### 17 December 2026 16:18 UTC · UADS §0 checkpoint

Five-hour remaining 9%, scheduled reset 20:54:44 UTC (21:54:44 Rome). Weekly bypass applies. Unsigned testing through b5a1073 preserves queued uploads after interrupted confirmation. Dashboard TypeScript, 98 dashboard tests, Chrome synthetic replay and 155 API tests passed. One HEVC fixture skipped. CI 50098444611 passed, recheck 50098808597 on resumption. Public desktop manifest signature verified against the repository key at 1.9.13 sequence 3001 b9bb02d. iOS runtime 575907f8c897d02ade15ac7f16cf0c671fb7ad25 returned 204. Neither establishes installed update activation. No builds, deployment or promotion.

Next resume AUTHN-346 by exercising the actual dashboard cold start with a synthetic cached session and offline transport, checking each sidebar route and reconnect, including profile avatar and read-only state. Reconcile retained orphan chunks after a failed queue write. Continue the viewer, encryption and OTA items above before newer acceptance work. Preserve production and the build start gate.
