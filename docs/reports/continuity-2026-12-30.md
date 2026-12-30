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

## Android cold start and edit replay

A disposable Android 36 arm64 emulator ran the dashboard with a temporary account and a local test service. The Android development build completed 506 tasks. The test kept a text file downloaded, interrupted a save by cutting access to the service, force-stopped the app and opened it again in airplane mode. The cached dashboard, ordinary folder list and edited text were available. The secure folder was absent. The second offline edit survived reconnection in the same reader. The service received exactly one accepted write for the final 25-byte note and its SHA-256 matched the expected contents. The same text remained after backgrounding. Library thumbnails also rendered in the emulator.

## Mobile sign-in

Changes 8395ded and 7344fcc use the same orbit and bottom card for mobile sign-in and the steps that follow. The user approved both the iOS dark and Android light initial layouts and the follow-up screens. On the iPhone 16 Pro simulator, the keyboard kept the code and Verify action reachable. Dismissing it restored the orbit. The method chooser, passkey handoff, email verification, email reply, account creation and back navigation used the same design. The passkey ceremony still uses the system authentication session. The signup and email screens used isolated fixtures. No real email, external security key or customer account was used.

On iOS 18.6 the native app presented a QR code and six digits without a browser. Entering those digits on the signed-in Android emulator opened review. Explicit approval on Android brought the initiating iPhone to its dashboard. This exercised the new pairing service and a synthetic account. Opening and cancelling QR sign-in also worked when adding another account. The camera path and real hardware remain separate checks.

Automated tests cover an invalid verifier, expiry, an expired or revoked approving session, denial, cancellation, single redemption, the absence of fresh authorization for sensitive changes, and connectivity interruptions. The dashboard type check and 308 tests passed. The API run passed 420 tests, with one decoder case skipped on macOS. Isolated browser checks also passed in Chromium and WebKit. These results cover the development clients. Release binaries, signed update feeds and the live web/API deployment require separate verification.

## Native-to-native recovery

On 30 December, with the application source at `33c2451`, the [cross-device check](../TESTING.md#native-protection-checks-in-installer-jobs) passed on an iPhone SE simulator running iOS 18.6 and an Android 16 arm64 emulator. A native iOS fixture registered a new vault, wrote a protected synthetic record and exited. A new Android process recovered the record and returned the expected content digest. An Android writer and a new iOS reader passed the reverse case with a separate vault. Both runs rejected the wrong session, retained the original signer until successful recovery, replaced it and rejected replay.

The ordinary native fixture suites also passed separately on the simulator, emulator, macOS Swift host and Java host. The extra iOS simulator signing check passed, as did both tests of the bounded request reader. A missing second target stopped the cross-device check before enrollment. This exercises the native implementations through fixture processes and disposable keys. It does not establish hardware custody, recovery from installed production credentials or independent approval for live enrollment.


## Additional disconnected sessions

A separate iPhone 16 Pro simulator running iOS 18.6 used the development shell, a local test service and synthetic data. Two photos were retained from a 403-item library. After terminating the app and taking the service offline, the saved items appeared in the normal viewer and swiping between them worked. Unsaved content stayed unavailable. Reconnection preserved the active photo. Removing one download left the second intact after restart. The share picker found a friend deep in the fixture list. It was dismissed without sending anything.

The simulator reopened a message and contact card offline. The calendar showed reminders above events. Completing a reminder offline, restarting with the edit still pending and reconnecting produced one accepted write on the test service. A second account reused a fixture folder ID. Its offline mail, profile and folder stayed separate from the first account’s saved images. Switching back recovered the first account’s copy. An explicit session rejection returned to account selection. A subsequent offline restart could no longer reopen the rejected account without signing in.

An isolated Safari simulator profile installed the dashboard to the Home Screen, loaded the updated worker, then relaunched the signed-out app while the fixture origin was down. The local shell rendered with the service unavailable. The signed-out test does not establish a physical Apple device’s storage retention policy. No real credentials, outgoing messages, or personal account data were used.
