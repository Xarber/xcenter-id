# Testing X-Center ID

## Source checks

Use Node 24 and install dependencies with `npm ci` in both `services/api` and `apps/dashboard`. Run `npm test` in each package. The API suite uses temporary SQLite stores and loopback services. Run `npm run typecheck` and `npx expo install --check` in the dashboard. Run `python3 scripts/validate-uads.py` from the repo root with the CI-pinned version of `jsonschema`. See `.github/workflows/uads-quality.yml` for the source checks and dependency audits.

## Directory navigation

With the Expo web server on loopback port 8137, run `node scripts/check-directory-apps.mjs` in `apps/dashboard`. The English and German scenarios include an isolated 2,000-person address book. They check that only 25 portraits load on the first page, navigation replaces those rows, search reaches the last contact, and clearing a query reuses portraits. Run `node --test src/directory-list.test.mjs` for queue priority, stale results and offline handling.

## Authorization transitions

From the repository root, run `python3 apps/dashboard/scripts/check-authorization-web.py PATH_TO_PREPARED_WEB_EXPORT --browser PATH_TO_CHROMIUM` with the existing Playwright environment. Optional `--captures DIRECTORY` saves isolated loading screens. The fixture pauses the entry script and session response separately, watches for Home elements, and checks consent and cancellation destinations. It uses synthetic browser data including a simulated passkey response. Run `node --test services/api/device-flow.test.mjs services/api/app-signin-result.test.mjs` separately to exercise the issuer and built-in callback handling.

## Isolated capacity checks

Run `node scripts/measure-capacity.mjs --large-accounts --check` from `services/api` to exercise large active accounts. Four signed-in owners each have 32 root files, 8 in a small folder, 256 in another, and 8,000 index-only entries divided among 20 archive folders. Each mailbox has 560 messages including 48 attachments. The harness asserts file identities, digests, byte totals, ancestry, mailbox pagination, trust and sort order. It also times an unrelated signed-in user opening Devices during each burst. The local concurrency-32 budget covers the slowest observed unrelated read as well as workload p95 and errors. The smoke variant runs smaller functional cases in CI. Use `--stress` for 64 and 128 simultaneous requests. These are isolated loopback measurements, not public capacity estimates.

Run `node scripts/measure-capacity.mjs --large-accounts --bursts` separately. It clears only synthetic file projections, requests the 256-item folder from 32 simultaneous clients without warming it, then searches cold mailboxes through the real inbox route. A second connection changes IMAP flags and another mailbox receives a delivery every 30 ms during mail reads. The final subject sort uses the newly populated cache. Use `--smoke` for eight clients or `--stress` for 128. Compare these with other cold runs on the same host. Cold timings include index creation and cannot be substituted for the warmed-run budgets.

Use `node scripts/measure-capacity.mjs --check --permissions` from `services/api` to validate an account's full grant list, one app in both directions, eligible cross-app publishers and Files with 20 nonempty app containers across 10,000 registrations. The Files case checks the distinct icons and sizes, and denies browsing or management of the private records including for a developer with no record-visibility opt-in. The same `--check` flag works with `--app-records` and `--app-writes` in separate runs. Each full series must contain exactly the expected scenarios at the target concurrency, with zero errors and the limits in `config/performance-budgets.json`. Use `--smoke` instead of `--check` for short correctness tests in CI.

From `services/api` run `node scripts/measure-capacity.mjs --smoke` for a small functional fixture. Omit the flag for the 100,000-profile dataset. Include scenario names to isolate work, for example `node scripts/measure-capacity.mjs inbox mailbox`. Use `--stress` for 64 and 128 concurrent operations. Run one measurement at a time on an idle machine with at least 2.5 GB temporary space. Standard output is a JSON report. Standard error shows progress. No external URL, account or database path is accepted.

The test starts a separate Node 24 child on a random loopback port with disposable synthetic data. It exercises real Internet Account authentication on DAV requests. The default series gives the file and mailbox handlers a synthetic owner to isolate storage costs. Each scenario warms the fixture before measuring a fixed number of closed-loop operations.

Run `node scripts/measure-capacity.mjs --check` and then `node scripts/measure-capacity.mjs --check --sessions` to enforce the local concurrency-32 [performance budgets](../config/performance-budgets.json) across both full series. Do not mix timing runs with other tests. The CI source workflow executes the small fixtures for response, isolation and error assertions without depending on runner speed.

Use `--sessions` for the real account handlers and cookie session lookup with profiles, devices, account switching, linked apps and activity. The `dashboard` scenario mixes those requests with file listings, mailbox and calendar reads and record store reads and edits. The record driver checks the session and calls the encrypted store directly. It does not measure OAuth issuance or provider-side network time. The large fixture uses 200,000 session rows and synthetic active profiles with a 16 KiB avatar payload. Cold keys and profiles are index fixtures only.

Compare first visits with `node scripts/measure-capacity.mjs --listing=uploaded`, then repeat with `--listing=parallel`, `--listing=legacy` and `--listing=indexed`. Each command creates a new disposable database and runs three dashboard bursts of 640 requests with 128 concurrent operations. The first burst includes opening HTTP connections. Each owner exercises all ten routes twice per burst. Compare the first burst across revisions, separately from repeats and the time to upload 1,024 small files. The parallel fixture uses 16 upload workers. The other modes send one file at a time. The legacy fixture clears both derived indexes only on its own temporary copy. The indexed control opens every folder before measurement. Use `--smoke` with any one mode for a reduced functional check.

For sustained traffic use `node scripts/measure-capacity.mjs --stress --soak dashboard`. Each level warms its connection pool and then issues requests for eight seconds plus drain time. Use `--endurance dashboard` to repeat ten eight-second windows at concurrency 64 in a single process, recording memory and event-loop delay at each interval. Stop and investigate if resident memory exceeds the 1,200 MiB local fixture guard. Repeat under the same conditions and compare per-case times and error counts. The counts measure request concurrency, not simultaneous people or a production service limit. See [measurements and limitations](reports/capacity-2026-12-26.md).

Use `node scripts/measure-capacity.mjs --transfers` for concurrent encrypted files. Eight authenticated synthetic owners each upload an 8 MiB + 721 byte file with a PDF signature. The fixture checks chunk acknowledgments, owner isolation, full downloads against per-user SHA-256 and 96 cross-chunk suffix or open-ended byte ranges against the expected bytes. The smoke variant uses two owners and smaller files. Times include the client, loopback and storage. The files are representative byte streams, not a document rendering test.

Use `node scripts/measure-capacity.mjs --documents` to open 32 authenticated SpreadsheetML previews belonging to eight synthetic users while a separate account lists devices. Compare the number of completed reads, their maximum elapsed time and cold and warm preview latency. The CI smoke variant checks response contents and account separation. See [measurements](reports/capacity-2026-12-26.md#large-document-previews).

Use `node scripts/measure-capacity.mjs --admin` for administrator search. This encrypts all synthetic profiles and gives the first synthetic session access inside the isolated fixture. It checks broad, name-only and narrow searches while a second account requests its device list. The report includes total search time and the longest concurrent read.

Run `node --test admin-profile-search.test.mjs admin-search.test.mjs admin-accounts.test.mjs` in `services/api` to check the returned page independently of machine load. It must omit deleted accounts, retain locked accounts, compare full names across word boundaries and return an exact total on a stable directory. A time or byte boundary resumes after the last processed username. Reassigning a handle during a scan must never replace a selected account with its new owner. Run capacity comparisons without a concurrent compiler or emulator pass and keep slow outliers in the report.

Run `node scripts/measure-capacity.mjs --directories` from `services/api` to fill two calendars and two address books to their 2,000-item limits. It checks cold and repeat requests with an unrelated account reading its devices. Add `--smoke` for the smaller CI fixture. Compare [full directory measurements](reports/capacity-2026-12-26.md#full-calendars-and-photo-heavy-contacts).

Run `node services/api/scripts/measure-portrait-capacity.mjs --check` to compare simultaneous contact photo reads. This is a local service measurement with synthetic encrypted vCards, four owners, 32 simultaneous calls and 1600 × 1200 source JPEGs. It checks cold duplicates, a full page of different images and six repeat pages. It excludes HTTP, account authentication and device rendering. Run `node --test services/api/directory-portraits.test.mjs` for ownership, source changes, cancellation and limit cases.

Run `node scripts/measure-capacity.mjs --app-records` to exercise encrypted collection lists, a shared inbox with 20,000 writers, public pages and a single published record. The fixture projects the first 100 shared and public addresses from the synthetic writes independently of the SQL page queries. Verify exact order, cursor and point reads even when encrypted search keys change the order. The full fixture adds 100,000 unrelated records plus 40 per active writer. It asserts the exact access boundaries, content hashes, ordering and cursor behavior on every request. It uses synthetic bearer identities and availability, so interpret it as a storage and HTTP benchmark. Use `--smoke --app-records` to verify the smaller case.

Run `node scripts/measure-capacity.mjs --app-writes` to check quota-bound creation against a verified 100,000-record service and a single 20,000-record account container. Each request writes a unique non-public record using the real revision and storage checks. Use `--smoke --app-writes` to exercise this with the smaller fixture.

Run `node scripts/measure-capacity.mjs --pins` from `services/api` to create and open secure folders on independent synthetic accounts while another account lists its devices. `--smoke --pins` reduces the owner count. The fixture never contacts a live account, email provider or authenticator.

## Isolated issuer checks

Use an HTTPS staging origin, a generated staging identity configuration, a separate database directory and a separate mail encryption key. Use `services/api/generate-identity-config.mjs` to create the issuer configuration. Serve the Expo web export through `services/api/account-web.mjs` and terminate TLS for the staging hostname. Scope WebAuthn to the staging origin. Use virtual WebAuthn credentials for browser automation. Keep production keys, passkeys and data out of browser fixtures.

The 17 November continuation used an isolated HTTPS issuer and Chrome at 390 px. The 21 API tests, two dashboard tests, dashboard typecheck and web export passed. The browser checks exercised:

- **Signup and inbox.** Select an available username and create a virtual passkey, complete the profile, deliver synthetic MIME to the isolated store, then load the 101st message, read it, confirm deletion, and reload to verify it is gone.
- **Authorization.** Link a sample client with selected scopes, exchange its authorization code with PKCE, request a new scope, and verify the expanded token. Unlink the client, verify that its existing token is denied and its entry disappears from Permissions, then link it again.
- **Friends.** Create and accept an invitation across two separately authenticated accounts, share a seeded record from a configured publisher, verify it appears for the recipient, then revoke it and verify that it disappears on reload.
- **Files.** Create a nested folder, upload a synthetic file, share it, and check the recipient receives the original bytes. The owner's session cannot use the recipient download URL. Revoking access makes that URL unavailable to the recipient. Confirm file deletion in the original folder.
- **Italian locale and message URL.** Repeat signup and mailbox paging, reading and deletion with the browser locale set to `it-IT`. The birthday label and core mail controls appear in Italian. Open the 101st message, return to the loaded list, then open its URL while signed out. Sign-in and reload both return to the message. Confirm deletion and recheck the inbox.

## Open verification

Run the account, privacy and mail flows separately on installed iOS and Android builds. A virtual WebAuthn credential does not establish physical FIDO2 compatibility. External mail needs an independent sender and inbox and verified public transport. Deployment must retain a checked recovery snapshot. Recheck both production volumes before every deployment, even after the [December recovery](reports/queue-2026-12-25.md). Changed-line and changed-branch coverage have yet to be measured.

## 18 November regression batch

The API suite now covers inbound verification with generated DKIM keys and fixture DNS, forged authentication headers, replay, expiry and SMTP delivery. Registry tests cover app restriction, restoration, deletion and ownership. Account tests cover support and replies while locked. The dashboard regression suite exercises missing Intl constructors.

Isolated Chrome at 390 px verified an old administrator session opening the menu with its existing passkey, the default avatar, user detail pages, mailbox warnings, locked-account appeals and reply history, and a descriptive mailto draft. A native-session confirmation rejected another browser account and confirmed only the original native session. Two public client fixtures verified wrong-client code denial and one-time exchange, followed by administrator restriction, restoration and deletion. Native installation and an independent external verification message remain open.


18 November final source batch: 24 API tests and 3 dashboard tests passed; dashboard TypeScript and the 16-declaration UADS structural check passed (using the existing temporary Python environment with jsonschema). Isolated Chrome covered admin renewal, native-bound renewal, account details/default avatar/warnings, app moderation, restricted support-only sign-in/replies, temporary mailto creation and cross-client authorization-code isolation. Actual iOS/Android devices and real external incoming verification remain unverified. The dashboard dependency audit fails on the unpatched picomatch advisory recorded in SECURITY.md; the API audit passes.


## Administration, navigation and hosted data expansion

The subsequent batch passes 28 API tests, 4 dashboard tests, TypeScript, web export and YAML syntax validation. Isolated Chrome at 390px covered theme/language persistence, drawer and main tabs, dynamic admin visibility, grouped profile editing, user verification, 2 GB quota, role grant/removal, hidden samples and public documentation. Actual OAuth tokens from registered public clients exercised app_data, source-collection consent and read isolation. Existing wrong-client/replay/moderation browser checks also passed.

New hosted-data regressions cover recipient ACLs, revocation, quota management authorization, backend-key isolation/revocation, private/public records, ciphertext at rest and authenticated publication flags. The Android signing parser was checked against the real failed-run output and extracts exactly the expected certificate hash; this is not a replacement for a new APK artifact check.

The email-related source changes made before the explicit pause are preserved, but provider sending, DNS completion, production email activation and external delivery are not verified. Native runtime evidence and measured changed-code coverage remain open. A green manifest validator is not full UADS compliance.


18 November mail batch: `npm test --prefix services/api` passed 30 tests. TLS IMAP checks use an isolated temporary certificate; SMTP transport tests disable TLS only on loopback. These establish owner isolation, active credential enforcement, flags/folders and bounded operations, not physical native behavior or complete mail-client protocol compatibility. Dashboard typecheck and four existing regressions passed. Independent external test arrival was confirmed by the user. Public mail-client connectivity, real inbound proof and installed native checks remain separate gates.

The full 30-test API suite also passed in the existing Node 24 Alpine server image. Its first execution exposed two test-environment dependencies: the 64 MB temporary filesystem was below the hosted-data 256 MB safety headroom, and the image has no openssl executable. The rerun used a 512 MB isolated temporary filesystem and an externally generated synthetic TLS fixture mounted read-only; application safety checks were preserved. `XCENTER_TEST_TLS_DIR` is test-only. Isolated 390px Chrome passed premium alias creation, On/Off/reactivation and mail-client credential creation/hiding/revocation. Render review found a long mailbox heading overflow and stale re-enable feedback; both were corrected.

### Trusted account, SDK, and pagination verification

On 26 November, the local Node suite checked that untrusted apps cannot request Administrative App Permissions, that sensitive consent requires confirmation, and that changing the user grant or app trust takes effect on subsequent API calls. A 520-account fixture confirmed that an authenticated administrator can filter and page past the legacy list limit.

A local Chrome test opened two real WebRTC connections, exchanged an offer and answer through the signaling handler, delivered a message on a data channel, and closed both peer sessions. The handler used synthetic app and account identities. This exercises local WebRTC signaling without testing public-network NAT traversal, TURN, or an installed mobile app.

For desktop source checks run `npm ci --ignore-scripts` in `apps/desktop` before `npm test`. This avoids downloading the Electron binary and still exercises the packager's file allowlist and universal binary matcher. Keep the desktop overrides constrained to affected major versions. Older tools use the legacy callable minimatch interface. The quality jobs run `npm audit --audit-level=moderate` against all three dependency trees, including build tools.

### Apple packaging dependencies

The dashboard constrains the property-list reader under simple-plist. Desktop constrains the copy used by electron-builder, osx-sign and universal. Version 5.0.1 addresses [GHSA-rwwr-mcmf-whxp](https://github.com/advisories/GHSA-rwwr-mcmf-whxp). The packaging tests run with Node 24, as in the workflows. They exercise XML, binary data and the actual build helpers without packaging an app. Keep both tests when updating this dependency, since older Node versions may not load the module through the same CommonJS entry points.

### Signed dashboard and release captures

For the complete set add `--include-media` to the capture command below. Use an empty, separate output directory. The photo fixture also requires the API's locked Sharp dependency, FFmpeg and the installed browser. The script runs both fixtures on the same export, checks PNG dimensions, rejects duplicate names and records a SHA-256 digest for every capture. Review the images before updating `apps/dashboard/public/assets/onboarding/` and keep the manifest with the images. These are browser captures, including the phone viewport.

On 28 December the signed 1.16.0 dashboard at `0e33a87` produced 40 checked captures. Both viewports exercised account-switcher hit testing and focus return, mixed selected-message actions, a friend share, moving a selection, media previews, cropping, trimming, release history and offline navigation. New artwork ships with the next dashboard package.

Run `python3 apps/dashboard/scripts/capture-release-web.py <verified-export-directory> <separate-output-directory>` with the existing Playwright environment. Set `CHROME_BIN` to an installed Chrome executable when using a system browser. The script cross-checks the export's revision against its HTML and reads version and history from that Git object. Verify the dashboard signature before using this check. A local development export without a revision remains unattributed.

The fixture uses only a loopback server and synthetic contacts, accounts, apps and permissions. It checks the visible mounted section, confirmation and cancellation, account navigation, linked permission state, contact disclosure, release history for the platform and offline access after a real worker installation. Reload scenarios with injected fixtures run separately from the service worker to prevent it from replacing the test page with the original shell. Use both sets of checks. A successful mocked navigation alone cannot establish offline shell availability.

On 26 December 2026 Chrome 159 passed the 1.13.0 `c119b53` dashboard at 1280 × 800 and 390 × 844. The local manifest contains 20 PNG files, each checked against the declared viewport, including the compact list, contact card and read/update switches. Manifest SHA-256 `692a3e5ec2558f1e874ec55410cb03a15a2f4eee1ff8294d8b856853539b771a`. The initial capture surfaced a missing fixture for linked permissions. After adding it the script also rejects the generic request-failure message. Browser exercise scripts also passed Calendar/Contacts in English and German, items, reconnection, offline workbook editing and 3D rendering against this signed source. These are browser results only. Native captures, touch interaction and third-party device interop still require compatible hardware or runtime.

## Trusted storage screens

From the repository root run `python3 services/api/scripts/check-trusted-panel.py` with the existing Playwright setup and Chrome (`CHROME_BIN` selects the executable), then `node services/api/scripts/check-trusted-restart.mjs`. The first starts a child fixture bound only to loopback with an in-memory database, synthetic identities and three isolated browser contexts. Neither test needs real accounts, a service deployment or a browser profile. Never publish or expose the test origin. Optional `XID_REVIEW_DIR` must be a private, existing local directory and captures only synthetic, idle device lists.

On 26 December Chrome passed mismatched identity, key re-entry, pairing, refusal, temporary read, device removal, recovery, replacement, reload, keyboard lock, page exit and an expired action after simulated suspension. The check caught a stale screen on a delayed timeout and passed after the decision handler locked it. Layout checks covered 1180px light, 390px dark and 320px dark with larger type. The restart check, 20 protocol tests and the Swift/JVM synthetic interop checks passed separately. The [pilot boundaries](ADVANCED_DATA_PROTECTION.md#trusted-screen-pilot) still apply. Desktop browser results do not prove native key storage or device recovery.

### Apple DAV transport

On a Mac with Swift already available, run `python3 services/api/scripts/check-dav-clients/check.py --apple-transport`. This mode uses Foundation URLSession and XMLDocument with temporary synthetic credentials, no persistent cookie or credential store, a random loopback port and same-origin redirects. It checks a bare hostname, well-known discovery, Basic authentication, principal and home resolution, default collections, writable preferences, modern and older sync reports, two-way changes, stale ETags and deletions. The fixture and its databases live in the same disposable directory. This exercises the networking stack separately from Calendar, Contacts and iPhone account activation.

For a real iPhone acceptance check, start with an empty calendar, let the account discover the home, check the existing calendar group and exchange one non-sensitive event in both directions. Check edit, deletion and revocation as separate operations. Do not copy device credentials into logs.

### Native protection checks in installer jobs

The iOS device job installs the locked API runtime dependencies and then runs `node packages/protected-storage/checks/interop.mjs apple`. Opening even a disposable database requires the application's SQLite driver. The source quality job separately checks that both fixture entry points can be imported before `npm ci`. Keep the host transport and the bounded request reader in `services/api/request-json.mjs` independent of the full server import graph. The server re-exports the same reader and uses the same error class, body limits and status codes. Run `node --test services/api/request-json.test.mjs` after installing the locked API dependencies to check parity.

### Protection checks on disposable simulators

The same six scenarios can run inside an already booted iOS simulator or Android emulator. Supply the actual target ID to avoid testing the host by mistake. The fixtures use synthetic accounts, an in-memory service and disposable test keys. They never use the installed dashboard's credentials. Set `TMPDIR` on the development volume first. For a private CoreSimulator device set, also set `XID_SIMULATOR_SET` to its absolute path.

```sh
node packages/protected-storage/checks/interop.mjs apple --simulator "$IOS_UDID"
node packages/protected-storage/checks/interop.mjs apple --simulator "$IOS_UDID" --signer
node packages/protected-storage/checks/interop.mjs android --simulator "$ANDROID_SERIAL"
node packages/protected-storage/checks/interop.mjs cross --simulator "$IOS_UDID" --emulator "$ANDROID_SERIAL"
```

The last command requires both disposable targets to be booted. It enrolls the iOS client, writes a synthetic private record and exits that process. Android restores the record through a fresh device signer. A second account exercises the reverse direction. Both tests compare the content digest, reject another session and reject reuse of the approval. Only temporary test pipes carry the recovery code. Each target has its own in-memory key store.

The Apple checks target iOS 18 or later. The second runs the app's Apple signing implementation with the simulator's signing service. The fixture store stays in memory. An unavailable signer fails the check. The Android command uses Java 17 and the installed SDK at `ANDROID_HOME`, platform 36, Build Tools 37.0.0 and an API 36 or newer emulator. Use an `emulator-<port>` serial and the corresponding `ADB_SERVER_SOCKET` if using a private ADB server. The harness requires an emulator property before staging test code and removes its unique temporary directory on exit.

These are protocol and signing checks. Separate device acceptance must cover the real first-party host, local authentication, durable protected key storage, lost-device recovery and revocation. A software-backed Android emulator should refuse hardware enrollment.

### Public entry traffic

After verifying a local signed export, run `node services/api/scripts/measure-dashboard-entry.mjs /path/to/release/web`. It serves only that public directory over a temporary loopback port. It compares decompressed content with local files, then checks repeated and conditional requests for eight public routes at concurrency 1, 32 and 128. It counts HTTP body bytes, excluding headers, TLS and unrelated assets. Repeat on the same export with the same runtime for comparisons. This is a local server benchmark, not a browser rendering measurement. Run `node --test services/api/dashboard-assets.test.mjs` to check cache lifetimes, replacement, symlink rejection, revision freshness and validators.

### Mobile offline files and reconnect

Use two disposable accounts with distinct folders, an ordinary album, a secure folder, a note and a reminder. Use an isolated test API and a test client. Keep deployment credentials and customer records out of the setup. Check an in-place update and a clean install separately.

1. On Android 16 open Files with drag and drop enabled. Verify the header, folder rows and file actions appear below the toolbar and can be tapped. Test an OS-aliased app data directory. Creating the first offline copy and opening Calendar must both work without a storage error.
2. Visit Files, Mail, Contacts and Calendar online. Keep one photo and a text note. Disconnect the API, terminate and relaunch. Check that the signed-in UI returns, only retained files open and protected folders are absent. Switch accounts offline and verify the two file trees remain separate.
3. While offline, edit the saved note, check the reminder and queue a photo from the picker. Restart again. Verify pending state, reconnect, then compare the account, destination, content digest and write count at the test API. Relaunch once more and check for duplicate writes.
4. With a short test session, open a retained note offline. Wait past expiry. Its contents should disappear and remain inaccessible on relaunch. Never extend a real session or change the device clock for this check.

Record whether the client used a bundled release or a development host with a loopback connection. Rechecking access can dismiss the file preview on reconnect. Check the restored folder and saved edit separately.

### Android tab clearance

In the disposable emulator, open a long notification in Mail and scroll to the end. Tap **Show plain text** and switch back. The last action should sit above Mail in the tab bar, including after an offline restart. With the Android accessibility hierarchy, compare the bottom of the main scroll view to the top of the selected tab. They should meet. Repeat with gestures and three-button navigation, then in landscape at 130% text size. Check the last Inbox row too. Open a photo in Files, verify the tab bar and its space disappear, go back and return to Mail. The message should retain its scroll position.

### Temporary storage and concurrent writes

Run `node scripts/check-offline-browser.mjs` from the dashboard with an installed Chrome. The isolated test makes IndexedDB reject Blob writes, checks a three-file save and offline readback, simulates a failed replacement, and asserts that oversized fallback files never request their body. Then it exercises normal Blob storage, including a 33 MiB download. Also check a fresh persistent and temporary WebKit store. Confirm a denied key store never results in a plaintext copy.

On macOS 14 or later with Xcode selected for the shell, start Expo web on loopback port 8137 from `apps/dashboard`. Run `node scripts/check-dashboard-reconnect.mjs`, then repeat with `--webkit=temporary` and `--webkit=isolated`. The latter runs use a fresh WKWebView with no access to the user's browser profile. Restrict HTTP requests to the random local fixture origin. The test removes its own uniquely named persistent store in a second process after WebKit has released its database handles. A failed cleanup fails the check. The hidden view runs with foreground scheduling. This measures a cold page reload in a session, not a closed private browser or a phone background transition. Run service worker tests separately because this fixture injects its synthetic API during each navigation.

Run `node --test service-write-batch.test.mjs application-data.test.mjs` in the API to check commit isolation and conflicting creates. Use `node scripts/measure-capacity.mjs --app-writes --check` with the same storage and background load across comparisons. Review the [27 December capacity report](reports/capacity-2026-12-27.md) for individual timings and test boundaries.

The same Chrome exercise checks that 25 parallel initial snapshots add one non-exportable key. It forces a rejected key write and recovery, account changes during generation, another tab clearing storage while an item is sealed, and a competing reminder edit. Run `node --test src/listing-pages.test.mjs src/pending-reminders.test.mjs` for the shared native and web journal policy. The reminder journal keeps its smaller application-level limit.

### Repeated grid reads

Run `node scripts/measure-capacity.mjs --media --check` from `services/api` on an isolated development machine. Compare 32 simultaneous requests for one photo, a grid with 31 more distinct photos, a repeat visit, and full-size previews. Each decoded result must match the synthetic account color and expected width. Both media and portrait checks apply the 32-reader p95 budgets in `config/performance-budgets.json` and fail if any measured case exceeds its target. These are isolated regression checks on development hardware. Compare like-for-like runs on one machine. Never direct this test at the appliance. Run `node --test thumbnail-work.test.mjs account-files.test.mjs render-capacity.test.mjs` to check disconnects, changes in access during decoding, secure folder restrictions, admission, eviction and isolation.

From `apps/dashboard`, run `python3 -B scripts/check-library-viewport.py --export /path/to/verified/web` with the existing Playwright and Chrome installation, or use `--metro` against the local development server at port 8137. Use `CHROME_BIN` to select Chrome. Six isolated runs check 250 synthetic photos or notes at phone and desktop widths. The first screen must request fewer than 90 previews and avoid horizontal overflow. Jump to the final item, check the selected frame after rotation and exercise selection and the context menu. This test serves synthetic files and never signs into a live account.

The API quality job runs `node scripts/measure-capacity.mjs --smoke --listing=parallel` and `node scripts/measure-tracked-history.mjs` from `services/api` to exercise shared upload commits, isolation and history projections. Timing on a shared runner is diagnostic. Use the full `--check` matrices for budget comparisons on comparable hardware. See [December traffic measurements](reports/traffic-2026-12-28.md).

### Simulator sign-in clearance

Use an isolated portrait iPhone with a blank signed-out session, English software keyboard, Passwords AutoFill strip and default text size. Start the existing idb companion against that simulator’s explicit device-set path, UDID and private Unix socket. Run `python3 apps/dashboard/scripts/check-simulator-entry.py /path/to/companion.sock`. The probe taps only the blank username field and compares the accessible control frames with the top of the keyboard. It enters no account and submits no request. Missing keyboard controls or a different foreground app invalidate the run.

Test both appearances, a shorter viewport, the largest accessibility text size, app relaunch and cancellation from system account setup. The entry scroll view must keep Continue reachable and avoid clipping actions. At large text sizes it drops redundant branding while retaining the account heading. The keyboard’s Go key and Continue use the same guarded submission. Verify code entry is still submitted only on six digits. On Android check system resize separately from the iOS keyboard adjustment.

For each configured dashboard language, pass `--language en`, `it`, `es`, `fr`, `de` or `pt` to the probe. Check the same blank entry at the largest accessibility text size. Keep the system keyboard language set to English so the probe can identify the Passwords strip. With a synthetic issuer, also try Go immediately after editing, automatic code entry when email is the sole method, an incorrect code, switching methods and retrying. Check errors and remaining attempts in the selected language. Avoid recording real usernames or codes.

### Local change lock during Calendar selection

Run `node scripts/check-dashboard-reconnect.mjs` in the dashboard against loopback Expo. On a browser with Web Locks the scenario opens an offline event while another operation holds its local changes journal. The form must stay locked until the operation finishes, then open the current revision, save, survive a restart and replay once. Run the same command with `--webkit=isolated` and `--webkit=temporary` on macOS. The loopback server times fixture delays for these windowless hosts so background browser timer throttling does not dominate the run. App timers are unchanged.

### Download lookups and container preferences

Run `node apps/dashboard/scripts/measure-download-index.mjs` for the synthetic lookup comparison, then run the dashboard reconnect check against a loopback Expo development server. Test a new profile with the first preferences read held, a failed request, retry, an explicit switch change, closing and reopening offline. Confirm that the checked state follows the saved account and that no switch accepts edits until the live request succeeds. [Results from 29 December](reports/queue-2026-12-29.md#container-preferences--authn-346--384).

### Gallery paging and thumbnail reuse

Use a loopback account with a few hundred photos, count preview requests by route only, and compare the same gestures from a fresh album. Scroll down one screen and back. Open the first tile, dismiss it and then open a tile past the midpoint. Rotate to landscape, swipe once, rotate back and toggle controls twice. Check the selected file name, the center of the full photo and the selected tile in the strip. A thumbnail may be reused while it remains in the same authorized list and fits the memory budget. After leaving the active view, refreshing the listing, changing accounts or entering a protected folder, do not reuse the previous list's cache. The unit test in `photo-preview.test.mjs` covers both eviction limits and request priority.

The same reconnect check takes a Web Lock on the synthetic account's reminder journal during its first online visit. The first reminder must render read-only even when other local changes are being saved. After leaving the page and releasing the lock, verify both reminders can be completed offline and replayed on reconnect after restart.
