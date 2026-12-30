# Offline continuity and update verification

30 December 2026 on testing. AUTHN-387, UADS-DATA-001 and UADS-QA-001. Tests used isolated synthetic accounts and private temporary profiles. No production logins or personal files were used.

An online save immediately following a replayed offline spreadsheet edit could leave the retained copy behind until another background refresh. Listings now wake the saved-copy worker when they identify a new digest. Consecutive changes coalesce per account. If an earlier transfer is running, the next change wakes the worker when it completes. Closing a view removes its listener.

The mobile navigation stack keeps a temporary reference to the open reader across a connectivity change. It has no name, content, token, URL or request closure. Reopening requires a matching account, ordinary folder chain, media type, item identifier, byte count and hash. A filtered favorite must still be a favorite. Offline access also requires a usable local copy. Protected folders, account switches and obsolete items cannot reuse a bookmark. No protected content is deliberately cached to simulate offline availability.

- The dashboard type check and 293 tests passed, including rapid changes during a transfer, account changes, navigation and stale-copy rejection.
- Chrome passed the mounted dashboard and cold-start sequence, saved photo paging, reconnect, scoped icons, mail and organizer replay, an interactive GLB model, and spreadsheet checks. The final CSV check requires the **second** edit, made online after replay, to be readable offline.
- Both isolated and temporary macOS WebKit profiles passed the mounted reconnect sequence including calendars, contacts, reminders, draft replay, bulk saving and gallery browsing.
- These checks exercise browsers and shared logic. Native navigation, signed update delivery, app backgrounding, hardware key custody and physical device use need separate evidence.
