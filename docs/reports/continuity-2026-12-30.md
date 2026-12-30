# Offline continuity and update verification

30 December 2026 on testing. AUTHN-387, UADS-DATA-001 and UADS-QA-001. Tests used isolated synthetic accounts and private temporary profiles. No production logins or personal files were used.

An online save immediately following a replayed offline spreadsheet edit could leave the retained copy behind until another background refresh. Listings now wake the saved-copy worker when they identify a new digest. Consecutive changes coalesce per account. If an earlier transfer is running, the next change wakes the worker when it completes. Closing a view removes its listener.

The mobile navigation stack keeps a temporary reference to the open reader across a connectivity change. It has no name, content, token, URL or request closure. Reopening requires a matching account, ordinary folder chain, media type, item identifier, byte count and hash. A filtered favorite must still be a favorite. Offline access also requires a usable local copy. Protected folders, account switches and obsolete items cannot reuse a bookmark. No protected content is deliberately cached to simulate offline availability.

- The dashboard type check and 293 tests passed, including rapid changes during a transfer, account changes, navigation and stale-copy rejection.
- Chrome passed the mounted dashboard and cold-start sequence, saved photo paging, reconnect, scoped icons, mail and organizer replay, an interactive GLB model, and spreadsheet checks. The final CSV check requires the **second** edit, made online after replay, to be readable offline.
- Both isolated and temporary macOS WebKit profiles passed the mounted reconnect sequence including calendars, contacts, reminders, draft replay, bulk saving and gallery browsing.
- These checks exercise browsers and shared logic. Native navigation, signed update delivery, app backgrounding, hardware key custody and physical device use need separate evidence.

## Mid-save outage and reconnect on iOS

The iPhone 16 Pro simulator on iOS 18.6 ran the current dashboard JavaScript in the existing development shell. An isolated account service on loopback dropped connections while the simulated device still had working Wi-Fi. Synthetic content and temporary simulator state stayed on the external development volume. This exercises the native navigation stack and local storage. It does not install an OTA or test a physical device.

The original editor lost a save when the service disappeared without a change of network. Foreground checks now recognize that failure. An interrupted text save can enter the encrypted outbox only with a matching owner, ordinary directory, supported editor, verified download, active session and unchanged source digest. No general write retry was added. Denials, cancellation, stale copies and unsaved files cannot use this path. An acknowledged edit uses the same conflict-safe replay as a save initiated offline.

The first replay could race the folder refresh. The reader now remembers the expected digest and byte length of its saved edit. On reconnect it waits up to five seconds for that specific replay before opening a newly authorized listing. If the result is uncertain it returns to the folder. File uploads can proceed separately. Only the displayed version drives the download button.

- The pre-fix request failed with the simulated connection loss. The corrected app saved the interrupted edit, reconnected, showed the edited note and kept the download badge. A further offline save also reopened correctly. The fixture accepted each write once, with updated owner, directory and checksum checks. The final two revisions were 30 and 33 bytes.
- A cold start without the account service used the saved dashboard. Files omitted the previously visible secure folder and reopened the ordinary saved note. Background and foreground transitions kept the unchanged reader in place.
- The dashboard type check and nine focused session, fallback and reader tests passed. Android app interaction and production-signed update activation are distinct checks.
