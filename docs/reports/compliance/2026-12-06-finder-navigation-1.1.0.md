# X-Center ID 1.1.0 Finder and navigation

Scope: mobile drawer above the system tabs, macOS native NetFS mounting, authenticated read/write WebDAV, regular file replacement, secure and hidden folder approvals. Relevant UADS requirements cover navigation, native builds, security, verification and deployment (§8–10, §16–18, §21–24, §43–44 and §51).

## Verification evidence

- Dashboard TypeScript, Expo package alignment and 22 dashboard tests passed.
- Desktop tests passed for issuer isolation, authenticated read-only compatibility and the new mount's locking and destination checks.
- The actual macOS filesystem smoke test (`apps/desktop/macos/finder-smoke.mjs`) mounted a synthetic account, created a directory, wrote and replaced a file, read it, renamed and deleted it, opened a PIN-protected directory, renamed and deleted it after separate confirmations, and revealed an existing hidden folder without creating a duplicate. The fixture was ejected. These tests use no production account data.
- Chrome with a virtual authenticator successfully created a folder passkey, requested approval from a different mount session, authenticated the folder passkey on the hosted approval component, and opened the folder in the mount. Physical passkey confirmation is not yet verified.
- API tests at `cf103be` passed 72 tests. The final backend passed 73 tests. A further server-side regression at `d2de8ca` passed all 12 account-file tests in isolated staging and prevents moving or recursively deleting a regular ancestor to bypass a protected descendant's approval.
- The [source quality run](https://github.com/Xarber/xcenter-id/actions/runs/47589363632) succeeded at `cf103be`. The [initial desktop preview](https://github.com/Xarber/xcenter-id/actions/runs/47589363508) passed all four jobs. The native preview for `cf103be` is [run 47589363470](https://github.com/Xarber/xcenter-id/actions/runs/47589363470).
- The installed Apple Silicon 1.1.0 app created a real writable volume using the user's existing session. The live test discovered a LaunchServices deadlock in Electron's main process; macOS was waiting on the loopback filesystem while the same process was opening the volume. The diagnostic stack contained LSOpenFromURLSpec. The old mount was ejected and the fix at `91c1fb0` invokes the OS opener in a separate child process. [Desktop retry](https://github.com/Xarber/xcenter-id/actions/runs/47589765490).
- Production web/API version 1.1.0 runs `d2de8ca`. Unauthenticated Finder access returns 401. Native and desktop runtime code in the initial preview is identical to this server-only follow-up, except for the later desktop opener fix.

The corrected desktop preview passed all four jobs. The Apple Silicon artifact checksum and strict bundle signature were verified, and the app was reinstalled while preserving its account profile. Using the existing live account session, the Go menu opened Finder's X-Center-ID window. The mount table confirmed a writable WebDAV volume and a live directory enumeration returned immediately with zero visible entries. This test deliberately did not write or delete production files. The signed-in app and volume remained connected at verification.

## Pending

The mobile artifact run was submitted and remains in progress at this checkpoint. Installed iOS/Android drawer gestures, physical folder passkeys, and Windows/Linux launches require separate device evidence.
