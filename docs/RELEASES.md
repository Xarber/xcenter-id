# Native preview artifacts

Starting with the 1.17.0 previews, use `xcenter-id-v<version>-ios-unsigned.ipa` and the same prefix for the Simulator ZIP, Android APK and AAB. Mobile preview names, signing inputs, runtime receipts, candidate collection and distribution use the same prefix. Previously issued links, installed app IDs, callback compatibility, secure storage names and historical Git titles are preserved. Use a matching preview revision for signing and publication. Desktop assets retain the X-Center ID product name.


The preview workflow runs four isolated jobs for the same source commit. Use the workflow dispatch when it is available or the dedicated `native-preview/` branch for an authorized one-off preview build. This branch mechanism keeps full builds off `testing` and does not publish a GitHub Release.

- iOS device builds produce an unsigned IPA that requires signing before installation.
- iOS Simulator builds use Xcode's simulator signing defaults with a local ad-hoc identity. The physical-device build keeps its independent unsigned packaging path. Running the simulator build with signing disabled omits the Keychain identity, which can fail even on the first read of an empty account store. After extracting the ZIP, `apps/dashboard/scripts/verify-simulator-keychain.py` checks the linked simulator entitlements for every architecture in the main app and its share extension. Validate startup on an installed simulator separately. Never add iPhone entitlements to a Mac host signature.
- Android builds require the four `AUTHNJS_ANDROID_*` release signing secrets referenced by the workflow. Each Android job checks configuration before downloading dependencies. Keep the existing signing identity when one has been established.
- GitHub Actions retains successful job artifacts with SHA-256 checksums. A preview build does not establish release readiness or physical-device verification.

## AltStore Classic

`scripts/generate-altsource.py` accepts the intended device IPA and its verified release receipt. The generator checks the checksum, device platform, bundle identity, version and build and derives size, minimum OS and privacy usage from the IPA. The receipt supplies commit, stable or beta channel, date, release notes, permanent HTTPS IPA URL and the verified entitlement list including extensions. A synthetic fixture passed and wrong checksums, versions and incomplete states were refused. A live source still requires an authorized permanent IPA URL and install verification. [AltStore source specification](https://faq.altstore.io/developers/make-a-source)

On 17 November the release secret inventory was empty. The local debug keystore is unrelated to update signing. The user selected the existing release key, so supplying it through an approved private route is the next Android signing step.

After checking the project, appliance signing directory inventory, local files and GitHub history, no matching release signing identity or signed distribution was found. The user authorized creating one. A dedicated PKCS#12 key was generated and verified locally with SHA-256 certificate fingerprint `85:B2:68:3B:00:6B:D9:6B:62:9C:B6:2B:9C:21:10:65:3E:3C:0F:DE:E5:E5:B7:28:2A:1D:E5:E3:52:D4:FF:44`. Protected files are outside the checkout and GitHub lists all four release signing secrets. Preserve these credentials for future updates. No build using this key has started.

The workflow checks that the configured keystore and each Android output match that fingerprint. It reads the APK signer using APK Signer and verifies the AAB with strict JAR verification and the configured alias. Workflow YAML and shell syntax passed. An isolated signed JAR confirmed the certificate extraction and strict verification. The full APK/AAB validation still requires a build run.

Run 44138528022 for `207627d` published private workflow artifacts for the unsigned device IPA, iOS Simulator and signed Android AAB. The universal APK completed Gradle assembly, then failed the final certificate comparison, so the workflow published no APK. The workflow now explicitly signs the assembled APK with the configured release key before independently checking the signer and architectures. A fresh run must confirm the change. This preview did not publish an app release or distribution metadata.


18 November preview preparation: run 44245479618 succeeded for iOS device, iOS Simulator and Android AAB. The APK certificate matched the expected identity, but the parser rejected its `V3.0 Signer` output. The source parser now matches the certificate-digest field independent of signer-prefix variants and retains the independent expected fingerprint. A later build result is required before claiming APK success. New navigation and hosted-data work needs a fresh preview; existing artifacts do not contain it. `config/release-metadata.json` records the unchanged private preview scope. No beta/main promotion or public release is authorized by this batch.

## Version history and onboarding

[CHANGELOG.md](../CHANGELOG.md) includes the original 1.0.0 milestone and X-Center ID 0.1.0 through 0.22.0. There were no published GitHub releases when these records were reconstructed. Older dates identify source milestones. The 0.15.0 development entry records transfers, account switching and the updated sign-in flow. Preview builds and production revisions have separate receipts. Version 0.22.0 records the integrated mail workspace and IMAP changes first deployed in the 4 December web rollout. Its source range runs from the preceding recorded milestone through the mailbox implementation at `dddcd77`. The web notes rollout does not publish native artifacts.

The structured source is `apps/dashboard/src/release-history.json`. Overview cards show up to three icon-led changes. Every version has a public web route at `/changelog/<version>` and a native deep link at `xcenter-id://changelog/<version>`. The Settings archive works offline from the installed app or cached web shell. Tap the version three times in Settings to reveal and enable Developer Mode to open source commit notes from a full changelog page. GitHub's public commit history remains available.

Run `node scripts/generate-changelog.mjs` with complete Git history. It validates the ancestry of the recorded source ranges and updates the public Markdown and technical notes. Run with `--check` to check for drift. For future published releases, anchor the range to the previous published ancestor on the relevant channel. Use Conventional Commit types and scope to curate plain-language notes. Record the release channel, installed version, native build numbers, artifact commit and deployment revision separately. Use distribution manifests only for actual published releases and verified artifacts.

The first visit opens sign-in. On web and native, onboarding first appears after sign-in with a completed profile. Settings can replay it. Completing or skipping acknowledges the current version. Returning users see a compact update panel once per user-visible version after the account is ready. Closing it or opening its full notes saves acknowledgment. Older installations retain the existing tour and release preference keys.

Web onboarding captures are tracked under `apps/dashboard/public/assets/onboarding`. To refresh and test portrait mobile and desktop web against an isolated synthetic account, export the web app and run `python3 apps/dashboard/scripts/capture-release-web.py <export-dir> <output-dir>` with Playwright and Chromium installed. The script serves the export on loopback, records the source revision, version, capture date and viewport, and checks tour navigation, release acknowledgment, old version links, Developer Mode gating and offline archive navigation. Developer Options exposes a screenshot preview and download for those captures. Native iPhone, iPad, Android phone and tablet captures are pending runtime access. Those tours use platform icons until genuine device-class captures are available.

## 26 November 0.18.0 preview and deployment

The [native preview run](https://github.com/Xarber/xcenter-id/actions/runs/45808671453) was submitted from `testing` at `82db70d` for iOS unsigned IPA, iOS Simulator, Android signed universal APK, and Android signed AAB. The subsequent deployment change fixes a server-only Administration search issue. Production serves `be221b0` with the same web and native client source. See the [deployment receipt](operations/XCENTER_ID_PRODUCTION.md#26-november-dashboard-0180-rollout). The preview workflow produces CI artifacts. Publication and physical-device verification are separate.

SDK source `73ac2ce` is on the SDK repository's `testing`, `beta`, and `main` branches. The [quality matrix](https://github.com/Xarber/xcenter-id-sdk/actions/runs/45807687102) passed for the functional source `b595357`. The follow-up commit adds two tests only, and all 14 SDK tests passed locally with Chrome enabled. The npm package versions in source are 0.4.0 for client, server, and web and 0.6.0 for Expo.

## 26 November 0.19.0 app container files

The [native preview](https://github.com/Xarber/xcenter-id/actions/runs/45822837633) was dispatched from `testing` at `f376cfb` for iOS device, iOS Simulator, signed Android APK and signed Android AAB. Two subsequent server-only commits authenticated stored file visibility and added a regression. The web/API rollout at `2a8f51d` uses the same dashboard source. See [production and rollback verification](operations/XCENTER_ID_PRODUCTION.md#26-november-dashboard-0190-rollout). This preview does not publish native releases.

Chrome against isolated fixtures verified the Files changes and captured representative web views at 390 px and 1,280 px. Installed iOS and Android behavior and native screenshots remain unverified. The prior 0.18.0 [preview run 45808671453](https://github.com/Xarber/xcenter-id/actions/runs/45808671453) completed successfully.

## 26 November 0.20.0 peer update

The [provider quality run](https://github.com/Xarber/xcenter-id/actions/runs/45838931269) passed at `c5beb38`. A [native preview](https://github.com/Xarber/xcenter-id/actions/runs/45838931627) was started for the same commit. A native release and physical-device verification remain open. Isolated browser checks verified record ordering and repeated Developer Apps navigation at 390 px and 1,280 px.

The [SDK quality matrix](https://github.com/Xarber/xcenter-id-sdk/actions/runs/45838776124) passed web, Swift, Android/JVM and Flutter/Dart at `7371295`. The browser peer tests used real Chromium WebRTC connections with fixtures for media and signaling. They exercised audio/video tracks, screen-track substitution, file transfer and independent parallel connections. Real capture selection, installed device checks and cross-network TURN are separate.

## 26 November 0.21.0 file metadata update

Web and API revision `6be04fe` are live. The release includes file digests, one-file metadata and editable app files. Public SDK source revision `19da834` is on testing, beta and main. See [production verification and recovery](operations/XCENTER_ID_PRODUCTION.md#26-november-file-metadata-rollout) and the [content hash contract](APP_CONTAINER_FILES.md#file-metadata-and-content-hashes).

## 5 December 0.22.0 native mailbox preview

Native Mail uses the integrated mailbox API, matching the already deployed web folder, search, filter, draft, Sent and organization features. The [native preview workflow](https://github.com/Xarber/xcenter-id/actions/runs/47503082020) and [source quality workflow](https://github.com/Xarber/xcenter-id/actions/runs/47503084961) were submitted for `82ac8e4`. All four native jobs are intended to produce preview artifacts. Local TypeScript, 22 dashboard and 65 API tests, Expo dependency alignment and validation passed. The existing preview at `a87610b` predates this UI. Installed native interaction and refreshed device captures remain pending.

## 1.0.0 release candidate

The dashboard uses marketing version 1.0.0 and native build number 33. Native and [desktop](DESKTOP.md) previews build from the same commit using the existing native-preview branch trigger. Desktop previews add macOS DMGs, a Windows installer, and Linux AppImage and Debian packages without publishing a stable release.

### Desktop preview 1.2.0

The independently versioned desktop preview adds the visible app containers to the Finder volume and branded native shortcuts to those folders. It uses the existing provider APIs; dashboard and mobile versions are unchanged. This is a preview, not a published stable release. See [desktop documentation](DESKTOP.md).

### Dashboard 1.2.0 and desktop preview 1.3.0 (6 December 2026)

Dashboard 1.2.0 uses native build 35. Desktop has the independently versioned 1.3.0 preview because the earlier 1.2.0 desktop artifact already provided app containers. This batch adds automatic per-account macOS mounts, grouped native branded shortcuts, background and login-item settings, developer-authorized Finder JSON record editing, web shell loading skeletons, and mobile navigation fixes. A signed and provisioned File Provider domain is not part of this ad hoc desktop preview. The [desktop guide](DESKTOP.md) documents the limitations and actual access path.

### Desktop preview 1.3.2

- **Finder navigation** now opens the selected account's mounted volume directly. The old Favorites shortcut tree is retired and its generated aliases are cleaned up on upgrade.
- The independent Apple File Provider components compile in the macOS matrix. Activation still requires a tested team-signed package.

### Desktop preview 1.3.3

- Removed the manual Finder shortcut for WebDAV. Account volumes still mount automatically. The tray identifies them as WebDAV volumes.

### Desktop preview 1.3.4

- Command–Q leaves X-Center ID running in the menu bar while background mode is enabled. Choose Quit X-Center ID Completely to disconnect.
- Command–comma opens Desktop Settings, which now shows the installed desktop version separately from the dashboard release.

### Web and desktop 1.3.5 and native 1.2.1 previews

Web 1.3.5 is deployed. The [desktop preview](https://github.com/Xarber/xcenter-id/actions/runs/47633994488) and [native preview](https://github.com/Xarber/xcenter-id/actions/runs/47633994545) build from `c6bba52`. The native release separates personal folders, app folders and collections into native push screens, with an independent release entry. The web and desktop share version 1.3.5. Physical trackpad and mobile gesture verification are separate from CI.

### Web and desktop 1.4.0 and native 1.3.0 previews (6 December 2026)

Web/API 1.4.0 serves revision `f88a909`. Native 1.3.0 uses build 37. The same source revision was submitted to the [native preview matrix](https://github.com/Xarber/xcenter-id/actions/runs/47658496791) and [desktop preview matrix](https://github.com/Xarber/xcenter-id/actions/runs/47658496801). These workflows build preview artifacts. Installed-device verification and publication are separate.

The native dashboard's platform stack now includes developer registrations, configuration and databases, administration accounts, registered apps and support requests, service-storage folders and collections, profile settings, mail messages, shared app data and device sign-in review. Back shows the prior native screen, and parent filters and pagination state are kept in the mounted parent. Sensitive device review data stays in memory and is excluded from screen identifiers. Mail composition, friend invitations and confirmation dialogs retain their modal workflows.

Chrome at 390 px exercised secure-folder PIN and virtual passkey enrollment/unlock, hidden-phrase reveal, password-manager signal invocation and the one-use cleanup handoff on an isolated fixture. An initial browser test recorded Signal API calls with a test double. A second Chrome run delegated to the real Signal API and confirmed the virtual authenticator held zero credentials after folder deletion. Physical password-manager cleanup and iOS/Android gestures require device verification.

### Shared 1.4.0 version

The 1.4.0 preview used the same marketing version on web, desktop, iOS and Android. Native build 38 superseded the earlier 1.3.0 preview. The [replacement mobile preview](https://github.com/Xarber/xcenter-id/actions/runs/47659009629) builds revision `30f9f35`. The previous desktop 1.4.0 preview remains applicable because its source and version did not change. Source quality checks enforce matching platform versions, package lockfiles and the shared changelog.

### 1.5.0 (6 December) and 1.5.1 follow-up

Web/API 1.5.0 is live at `b3c0662`; native build 39. [Source quality](https://github.com/Xarber/xcenter-id/actions/runs/47696642937) passed. [Native matrix](https://github.com/Xarber/xcenter-id/actions/runs/47696646215) and [desktop matrix](https://github.com/Xarber/xcenter-id/actions/runs/47696648849) were in progress at last check. All 36 dashboard, 76 API and 16 desktop tests passed; 31 staging tests passed and structural UADS validation passed. 1.5.1 (native build 40) refines the library into a dense grid and adds an in-app protected 2048px rendition viewer. TypeScript, 36 dashboard tests, 14 focused file API tests, and actual desktop/mobile Chromium fixture gallery and Previous/Next viewer checks passed. Native physical device tests remain outstanding.

### 9 December — 1.9.7 fullscreen libraries and native sharing

Production web/API revision
`a63d8d6261fdd658417e608ea3b8d4f5576f0c92`
was deployed successfully on loopback port 18930 using
`xcenter-id-public-a63d8d6`.

The existing runtime image and dependencies were reused.
The isolated candidate passed revision, OIDC discovery and
anonymous file denial checks. Nginx validated and the external
public revision matched the deployed revision. The default
anti-framing policy remained DENY for anonymous file responses.

All seven pre-cutover SQLite snapshots passed quick_check.

Rollback:
- Previous container: `xcenter-id-public-f7aa27b` on port 18928.
- Database snapshots:
  `/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-a63d8d6.63g0fjsn`
- Saved Nginx configurations:
  `/srv/xcenter/infra/changes/pre-dashboard-a63d8d6.una7350a`

Restore the saved proxy configurations and validate/reload Nginx
to return to the previous application revision. Do not restore
database snapshots without assessing subsequent live writes.

SMTP and IMAP were unchanged.

The native build workflow completed successfully:
- iOS unsigned device IPA
- iOS simulator
- Android APK
- Android AAB

Native marketing version 1.9.7, build 52.
Build receipt:
https://github.com/Xarber/xcenter-id/actions/runs/48252422478

The initial desktop workflow failed because an existing test
expected app-container file replacement to remain permitted.
The test was updated to enforce the new overwrite prohibition
while preserving permitted rename and deletion assertions.

Corrected desktop revision: `fb2807f`.
Build receipt:
https://github.com/Xarber/xcenter-id/actions/runs/48260093723

Desktop workflow status at receipt capture: success

- macOS Intel: success
- macOS Apple Silicon: success
- Windows: success
- Linux: success

Remaining limitations:
- Authenticated feature acceptance and physical-device runtime
  verification remain deferred.
- iOS share-extension installation and App Group behavior
  remain unverified despite successful compilation.
- Finder library mutations require real mount verification.
- Secure .library archive import/export remains deferred.
- Historical Antigravity and NVIDIA contribution reviews remain
  deferred by user request.
- Appliance root storage remains critically low.
- Automatic backup timer scheduling requires attention.

## Main-branch release orchestration

The production release workflow on `testing` is prepared for automatic execution after promotion to `main`. On `main` it runs source quality first, runs the mobile and desktop matrices, signs the canonical desktop dashboard, and signs the mobile OTA candidate after verifying the exact native artifacts and workflow attempt. Development pushes to `testing` do not start the full release. Existing manual preview and signing dispatches remain available.

Production activation and installer publication are still pending. The protected `dashboard-signing` and `mobile-update-signing` environments allow `main` and retain the existing `testing` rules. Before promotion, configure a protected production deployment environment and a scoped route to the appliance. Connect that route to staged API and canonical web cutover, signed desktop and mobile bundle activation, recovery, GitHub Release publication, and distribution metadata. A signed candidate artifact is not a production deployment.

### Alternative installation after publication

Generate the AltStore Classic source with `scripts/generate-altsource.py` from the exact published physical-device IPA and its verified release receipt. Keep stable and prerelease feeds separate. The receipt must contain the permanent GitHub asset URL, package hash and compiled entitlement list. A simulator package cannot be added to the feed. The unsigned device IPA must use a supported signing flow. Verify App Group and Share Extension entitlement compatibility with that flow. [AltStore source specification](https://faq.altstore.io/developers/make-a-source).

For Obtainium, use the [X-Center ID GitHub repository](https://github.com/Xarber/xcenter-id) as the app source and select the `android-universal.apk` asset. Keep prereleases disabled for stable tracking. Nightly tracking requires explicit prerelease selection and a release-title filter that matches the actual nightly naming policy. The Android package and release signing identity must match the installed copy. [Obtainium source and deep-link reference](https://github.com/ImranR98/Obtainium/blob/main/docs/DEVELOPER_GUIDE.md).

These paths depend on permanent public release assets. The release candidate and preview workflows produce expiring Actions artifacts. They do not by themselves establish installable public feeds.

## Nightly installer distribution

The nightly workflow runs daily at 03:30 UTC and supports manual dispatch. It looks for a successful production installer run for the exact current `main` revision and reuses that run's matrix. A scheduled run skips a revision whose installer matrix is unavailable. A manual verification fails with that reason. Nightly runs never start a new installer build or change hosted services.

The installer verifier checks all nine artifacts against the original candidate, reads the compiled iOS and Android identities and build numbers, and independently verifies the Android release certificate. Official installer tags use `nightly-<Android build>-<iOS build>-<revision prefix>` or the equivalent `stable-` prefix. Both native build numbers must advance across channels. The first public distribution must advance beyond build 59, the last deployed release baseline. A public installer from an older tag scheme requires an independently verified baseline before further publication.

Enable publication through the `XID_NIGHTLY_PUBLICATION=enabled` repository variable once the `nightly-distribution` environment is configured for trusted `main` runs and the device distribution flow has passed acceptance. Manual runs default to verification only. The publisher uploads to a draft, compares every size and checksum with GitHub's uploaded asset records, and publishes a prerelease only after the full matrix matches. A retry can resume a matching draft. Published installers, receipts and checksums are retained. The workflow never deletes a prior release.

For Obtainium, add the GitHub repository as the source using the following URL in Android. Match APK assets with `(?i)^xcenter-id-v[0-9]+\.[0-9]+\.[0-9]+-android-universal\.apk$`. For nightly tracking, enable prereleases and filter release titles with `^X-Center ID Nightly ` and sort by release date. For stable tracking, keep prereleases disabled. A preview installed with another signing key needs a migration before Obtainium can update it. These settings become usable after the first matching release is published. [Obtainium add-app link](obtainium://add?url=https%3A%2F%2Fgithub.com%2FXarber%2Fxcenter-id) · [Obtainium link format](https://github.com/ImranR98/Obtainium/blob/main/docs/DEVELOPER_GUIDE.md#deep-links-obtainium-scheme)

For AltStore Classic, generate the source only after the device IPA has a permanent verified URL, compiled entitlements have been inspected, and the supported sideload flow has been tested. Use separate stable and nightly feeds. A simulator archive and an expiring Actions artifact are ineligible. A published AltStore feed and its Add to AltStore action still depend on that acceptance. [AltStore source specification](https://faq.altstore.io/developers/make-a-source)

Manual production dispatch also supports `dashboard` mode. It signs the canonical web export without native or desktop installer compilation, using the same protected `main` workflow and production sequence allocation. The `dashboard` preflight rechecks the signature and all bundled files against the pinned public key. The `installers` preflight additionally binds the bundle to the installer matrix. Neither preflight changes the live issuer.

The AltStore generator checks the compiled device IPA's source revision against the release receipt. After a verified source is hosted, run `scripts/generate-altsource.py` with `--add-link` and the permanent source URL to print its Add to AltStore Classic link.

Stable publication is available through the same verified installer workflow with `channel=stable`. It requires the protected `stable-distribution` environment, `XID_STABLE_PUBLICATION=enabled`, and a specific main revision whose signed dashboard digest is already live. Main promotion and appliance activation are separate release steps.

## 1.9.15 source handoff

The development branch contains synchronized web, desktop, iOS and Android version 1.9.15 with native build 61. Promote the exact tested source and use the canonical signed web export, compatible API and installed artifacts. The archive and editing routes require the new API. For operator staging and routing rollback, follow the [production runbook](operations/XCENTER_ID_PRODUCTION.md#operator-staged-cutover).

The optional **Signed mobile OTA candidates** update-only dispatch is for later dashboard changes with unchanged native inputs. In the protected signing environment, set `XID_APPROVED_INSTALLED_NATIVE_REVISION`, `XID_APPROVED_INSTALLED_IOS_RUNTIME` and `XID_APPROVED_INSTALLED_ANDROID_RUNTIME` from the exact binaries verified on device. Supply the original successful native preview run and its source commit. The workflow rechecks all four compiled artifacts and compares the candidate tree before exporting new bundles. The approved installed values must match the verified device IPA and Android APK receipts. With an update-only artifact, append the signed candidate commit to `deploy/xcenter/fetch-mobile-candidate.sh` after the normal five arguments. Verify the signed assets and installed runtime health before any activation.

### 1.10.0 preview diagnostics

Mobile and desktop expose **Update diagnostics** directly in Settings. Web Settings show the revision served by the current deployment. On compatible browsers, Version history can generate an optional local summary of recent public changelogs. The current model selection and cache policy are described below.

The macOS DMG retains the two Finder drop targets and uses white tiles and a minimal drag guide. The editable overlay lives in `apps/desktop/macos/dmg-install-guide.svg`. The usual background generator produces both PNG scales.

For appliance fixture verification, the `verification` target in `deploy/xcenter/photo-runtime.Dockerfile` adds the OpenSSL CLI. Use the complete source checkout so the test-only `packages/protected-storage` import resolves, and put temporary storage on a dedicated test volume. The default `production` target retains the slim runtime.

What's New keeps the previous acknowledged release as the baseline for the current upgrade. The dialog shows up to three highlights with optional on-device summarization. If any features or fixes are omitted, the heading reads **Highlights** and the dialog gives the remaining count. **Read all changes** opens the complete range from that baseline to the current build. Version history retains all earlier releases. Browser summaries use that same range and split long inputs into batches. The complete notes remain readable without a browser model.

Every official desktop installer now embeds enabled OTA trust. Use the protected preview workflow on `testing`; branch-triggered disposable desktop packaging has been retired. Native signing covers the compiled runtime of every device, Simulator, APK and AAB artifact. It signs once per distinct platform and runtime pair. Same-platform variants may reuse a JS export only after their managed source fingerprints match. A build can receive an update when a matching signed candidate is published.


### Summaries across skipped updates

The version history action and automatic What’s New panel share the public notes since the user's previous acknowledgment. The three highlights never limit the model input. `release-summary.ts` processes the features and fixes of each version separately, up to four entries and 1,400 UTF-16 units per call. When at least two features make up part of a longer release of four or more entries, feed the model pairs, keeping the final three together when needed. This gives each detail more space in a short answer. Shorter releases stay together when they fit. Split oversized entries without dropping their tails. Process groups one at a time, show progress and keep every generated paragraph. Close the model on completion or interruption. A new cache format matches the chosen language, ordered versions and public text exactly. Only the last complete result is reused.

Web checks for an already installed Summarizer or Prompt API. The Mac app ships a native helper compiled from the same Swift provider as iOS. The system model must support the requested language. An unavailable or failed model leaves the full history and a retry action. There is no remote or prewritten fallback, and no model download on launch. See [measurements and remaining platform coverage](reports/local-ai-2026-12-28.md).

### AUTHN-346 development diagnostics

Mobile Settings includes a manual compatible update check using Expo Updates. The next launch can apply a downloaded update. Desktop Settings reports the active signed bundle, packaged revision and fallback state. The main release workflow assembles signed candidates. Confirm actual staging, activation, rollback and running revision separately. No OTA promotion is implied by candidate creation.

### Mobile feed isolation
The self-hosted manifest endpoint serves stable releases only. Binaries without an Expo-Channel-Name header retain their original stable behavior. An explicit stable request uses the same platform, signature and runtime checks. Other channel names receive 204, including ambiguous combined values. The header participates in Vary. Do not treat this header as an authorization control. Preview binaries currently target the stable feed by runtime. No beta feed is published here. The native headers stay unchanged because the installed Expo Updates 58.0.23 tracks header changes when invalidating its downloaded update cache.

On 17 December 2026 the local macOS Electron acceptance probe used a disposable profile, local signing fixtures and the pre-existing 10 December dashboard export. A signed trial survived reopen, a broken signed trial restored the prior release and was not retried, account cookies and preferences survived, and downloads carried no account credentials. 361 focused feed, staging and desktop bundle tests passed. This does not verify a new installer or production promotion. The public service still returned 204 for the previously reported iOS runtime.

### Read-only live update comparison

For a complete release use `node scripts/verify-live-updates.mjs --signed /path/to/signing-receipt.json` on Node 24 after validating the installer matrix, mobile staging receipt and signatures. The operator reads the local signing receipt and requests each distinct shipped runtime, including Simulator and Play builds that differ from device and APK. The check fails for missing native inputs, mismatched revisions, ambiguous release IDs, signed rollback directives, different default and explicit stable responses or a stable manifest offered to the testing channel. No receipt is uploaded. Only the signed manifest and verified bytes are trusted. A successful response for an unrelated runtime does not make an older binary compatible.

See the [26 December activation report](reports/queue-2026-12-25.md#1140-production-and-activation) for the first four-runtime production check.

On Node 24, run `node scripts/verify-live-updates.mjs ios/mobile-export-receipt.json android/mobile-export-receipt.json` with the two receipts from the verified native installer workflow. Keep the receipt paths in platform order. Use the same checkout and certificate that supplied the installer trust settings. The probe asks for the default stable channel, compares public web revisions before and after the probe, checks desktop API compatibility, and verifies signed manifests and content hashes in memory. It does not publish, install, activate or execute the downloaded assets.

This is a **strict parity** check for a paired release. An older valid desktop bundle or no compatible update (204) fails parity even when the client can safely use its embedded copy. A rollback directive requires separate multipart and installed client validation. Independent probes do not establish device acceptance. A preview receipt does not authorize promotion to stable.

On December 19 the live web revision matched the canonical 1.11.0 export of run 50170856730 attempt 2. The signed desktop feed still offered 1.9.13. The iOS and Android receipts from 50170856377 matched the pinned certificate but neither runtime had a published update. See the queue archive for details. Keep installers paired with their production revision. Recheck parity after the next authorized stable update.

The three highlights in What’s New pick one feature per recent version first, then fill any remaining slots. Full notes keep the original version order. The shared release history remains in English. Mobile, web and desktop localize the 1.13 and 1.14 text, including the highlights, in the six dashboard languages. Older entries without translations and raw commit descriptions keep their original wording.

## Partial production retries

For new full production runs, retry failed jobs in the same workflow run as long as all required artifacts remain available. The release workflow queries paginated Actions jobs for all attempts. The latest job for each native target must have succeeded in this run on the exact revision. An ambiguous job, a failed newer attempt or an absent export blocks signing. The verifier regenerates each compiled receipt with its original attempt and still validates the installer bytes, embedded runtime, export, package identity and signing certificate. A replaced native target requires a subsequent signing job. A successful signing job cannot be reused after a newer native build.

The candidate records each native producer, the signing job and the canonical dashboard attempt separately from the candidate attempt. It compares all four signed installer hashes and runtime identifiers against the downloaded originals. Desktop installers must embed the exact canonical dashboard. Production preflight checks the producer map against Actions again. An operator must still stage the matching API and approved cutover for the final candidate attempt. The separate testing signing workflow retains its single-attempt rules. Older production workflows run their original scripts on retry. Do not mix partial results from an older workflow or substitute a new installer for missing artifacts.

### Partial build retries

GitHub can list a successful job again under a new ID and attempt when only failed jobs rerun. For signing, collection and preflight, use the complete jobs history with `filter=all`. Resolve the newest successful row back through consecutive identical executions using runner ID, runner name, start and finish times and the entire step history. A changed execution, gap or missing evidence stops the match. A failed latest job, duplicate or wrong revision still fails verification. Each artifact must independently match the resolved producer receipt. Re-running an older workflow uses its original source, so a change to this verifier requires a new production run.

### Web updates with open tabs

Production exports embed the source revision in the public HTML. Settings displays that loaded revision, including offline. Settings → Check for updates asks the browser to check the worker. Returning to a visible tab or reconnecting also checks after five minutes. Electron uses its existing signed dashboard mechanism.

The worker downloads the public shell and assets without credentials or redirects, bypasses the HTTP cache and checks each SHA-256 against the export before taking control. Partial downloads and mixed-version responses fail installation. The incumbent continues serving its cache. A successful update takes effect on the next navigation even if another tab stays open. Open editors keep their memory. A notice offers an explicit reload with release highlights. The immediately preceding public cache can supply hash-named chunks to older tabs. Account responses, credential-bearing requests and authentication navigations remain outside this cache. The hash check detects mixed exports. Release authenticity still comes from signed staging and the HTTPS origin.

For a client still running the old waiting-worker logic, close all tabs and standalone windows for the site before reopening, or open the homepage with a version query. Clearing site data can discard offline work and is unnecessary.

### Activating the signed desktop feed on X-Center

For a successful full main release, start with the authenticated installer preflight. Use the exact `candidate.json` it checked, record that file’s SHA-256, verify the canonical dashboard receipt with all producer attempts and keep the two manifest files byte for byte. The web/API cutover and the update feed are separate. A stable desktop update may follow only after the new public revision and its API passed smoke checks.

The operator keeps a root-owned, non-writable release tree under the existing appliance release directory for that revision. Place the verified web tree in `stage/web`, and the verified `candidate.json`, `receipt.json`, `manifest.json` and `manifest.sig` in `proof`. Use a trusted operator checkout and the existing desktop feed directory. Under the same production file lock, run:

```sh
flock -xn /run/lock/xcenter-id-production.lock node deploy/xcenter/activate-desktop-update-cli.mjs \
  --activate "$REVISION" "$RUN" "$ATTEMPT" "$MATRIX_SHA256" "$PREVIOUS_FEED_DIGEST"
```

Derive the previous digest from the verified live manifest. The CLI checks the data mount, ownership, explicit matrix approval, producer identity and TLS virtual host revision, then uses the desktop client's pinned public key. It never needs a private key. The publisher checks protocols, all signed assets and release order, preserves the prior immutable release and atomically replaces the pointer. A retry resumes an already published identical release. Unknown files, a changed current digest or invalid signatures require inspection. A later bad release needs a fresh signed release with a higher sequence for clients that already accepted it.

After activation check the public feed, its signature and every referenced file with the live comparison procedure above. Recheck installed desktop activation, offline reopening and rollback independently. A successful feed verification cannot establish client-side activation.

On 26 December 2026 a network-isolated, unprivileged rehearsal on the appliance used a disposable copy of the previous desktop feed. It rejected a stale digest and applied the real `c119b53` dashboard twice, verifying 56 assets each time. The live pointer was unchanged by this rehearsal.

### Retrieving job history for a partial retry

The [Actions jobs endpoint](https://docs.github.com/en/rest/actions/workflow-jobs#list-jobs-for-a-workflow-run) returns the latest attempt by default. Use `python3 scripts/workflow_jobs.py OWNER/REPOSITORY RUN_ID` for the complete history used by signing, collection, preflight and mobile activation. It requests 25 jobs per page, retries only a timeout or temporary 500/502/503/504 response up to twice, and emits nothing unless job IDs are unique, the run matches and all pages cover the same declared total. An incomplete list, a permission failure or a changing total stops verification. Do not select an older attempt by hand.

Run 51385776380 produced the simulator on attempt 6. Attempts 6 and 7 failed before signing on a GitHub HTTP 502 for the older 100-job request. The smaller-page reader retrieved all 112 jobs in that same run and verified native producers 3 (device), 6 (simulator) and 1 (both Android packages). This verifies provenance only. A change to the reader on a different commit cannot change the workflow definition used by a rerun of an existing commit.

## Update bursts and delivery limits

`services/api/update-delivery.mjs` uses the queue in `render-capacity.mjs`. Include both modules with the delivery routes whenever staging operator tools outside the full source tree. No publication format or API protocol changes.

Each desktop feed admits four active transfers. The mobile service defaults to eight. Each waits for at most 128 additional requests for up to 2.5 seconds, alternating between manifest checks and assets when both are waiting. If capacity still runs out, clients receive HTTP 503 with a one-second retry hint. An active transfer reserves capacity until both I/O and response transmission finish. A disconnected waiter leaves the line.

Overlapping desktop reads share verification only within one publication root and exact path. Mobile checks share signature verification only for a matching platform and runtime within one configured trust context. Channel checks, current and embedded update IDs, rollback rules, GET/HEAD and multipart negotiation remain per request. No result or failure survives completion of its read. The next check reads the current pointer again. Mobile asset streams retain their own handles.

Run `node --test update-delivery.test.mjs desktop-bundle-routes.test.mjs mobile-updates.test.mjs` from `services/api`. The two loopback bursts use fixture signatures and concurrent device requests. Test live assets and runtimes separately after a release.

### Desktop preview ordering

Both manual testing dispatches can sign a desktop-compatible dashboard. The installer workflow calls the reusable desktop workflow. The web-only export can also start it directly. [GitHub numbers runs per workflow](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts), and [a called workflow receives the caller context](https://docs.github.com/en/actions/reference/workflows-and-actions/reusing-workflow-configurations). Comparing those counters directly can make a later preview look older.

Before signing on `testing`, `scripts/desktop-preview-order.mjs` reads the [run metadata](https://docs.github.com/en/rest/actions/workflow-runs) for the exact dispatch. It adds that run number to the highest run number observed for the other caller by the original dispatch time. Same-second ties use run IDs. This combined ordinal takes the place of the old single caller number. Attempts still occupy the low three digits. Adding both sequences leaves gaps for other jobs but keeps earlier retries below later dispatches. Use this method only for these two existing workflows with retained history. Deleting run history or recreating a workflow requires a sequence review before the next dispatch.

The lookup is read-only and separate from the signing step. A missing prior counter, wrong source, unrecognized workflow or unavailable metadata fails before signing. Inspect the Actions read permission and run history before retrying. Do not lower a client's high-water mark to take an old export. Stable dispatches keep their own higher range and need no extra lookup. This is ordering for signed artifacts only. Publishing or activating an OTA remains a separate release operation.

### Reproducible Expo runtimes for local and hosted builds

[Build 76, version 1.19.0](reports/production-76-2026-12-30.md) is the baseline for the December 30 signed feeds. All five previously tested build 75 runtime headers returned 204. Those clients need a one-time installer upgrade to get onto the matching feed. Verify compatibility using the actual runtime on a device, since the marketing version alone does not determine eligibility.

For Expo 58, install from the lockfile in a clean checkout, run the matching preparation steps from the native workflow, then run `node scripts/resolve-mobile-runtime.mjs ios /path/to/receipt.json` in the dashboard (or substitute `android`). Export `EXPO_UPDATES_WORKFLOW_OVERRIDE=managed` for prebuild and compilation, including local Xcode builds. Keep the generated top-level ios and android directories ignored. Do not set a fingerprint string. The managed policy recalculates the fingerprint from native dependencies, platform configuration, the autolinked platform module, preparation scripts and the signing certificate. A local change to a native module must produce a different runtime. A local build can share updates with a release only when the reviewed sources and embedded fingerprint match.

The native producer and protected signing job independently read the binaries. A difference from the source calculation stops publication. The release still needs four verified installers. A shared runtime on two targets of one platform requires one signed manifest. Historical receipts with different compiled fingerprints remain readable. Never add a runtime alias or reassign a previously compiled binary to a new runtime. Users of incompatible builds install the new binary once.

### Mobile update controls

The stable channel header is explicit. Legacy clients without the header still receive the stable feed for their own runtime. The native loader retains its built-in recovery check. The app checks at launch, on foreground and after reconnection with a 30-minute throttle and a one-minute retry delay after failure. Update diagnostics contains separate preferences for checking and downloading automatically, with automatic downloads restricted to Wi-Fi or Ethernet by default. Manual checks display signed release details and total uncompressed asset size before a download. The user can restart from Settings or wait until the next launch. An active editor is never forcibly restarted. The update manifest includes up to three highlights from the same shared history as What's New. The binary revision, active revision and update ID remain separate.

### Desktop update controls

In Desktop Settings, **Check automatically** controls startup and foreground checks. Background checks on returning to a running app are spaced at least 30 minutes apart after a response. **Download automatically** controls staging. Switching off both still permits an explicit check. Update diagnostics remain available separately. Finder and login settings only appear on macOS.

The main process checks the production API protocol and signed manifest before offering a download. It verifies the small release notes file against that manifest. Older releases without this file have version and download size only. Manual approval is bound to the exact digest shown. A changed feed requires a new review. A download never replaces an active window. Restart rechecks compatibility, signature, ordering and content, then uses the existing health trial and rollback procedure. A failed trial stays excluded. An unavailable server leaves the current bundle intact. A new desktop executable still requires installation.

### Android installer verification · 30 December 2026

The public installer verifier checks the fingerprint of the signing certificate after a successful `apksigner verify --print-certs`. Build Tools 37 emits a V3 scheme prefix where older tools numbered the signer. Accept one recognized certificate line with the pinned SHA-256. Reject an unknown identity, an unfamiliar format, missing certificate details or additional signers. Do not substitute the digest of the public key. The release key has not changed.

[Distribution run 52737013705](https://github.com/Xarber/xcenter-id/actions/runs/52737013705) on the older main branch rejected the certificate format. The existing build 75 APK and unsigned IPA from [52467846185](https://github.com/Xarber/xcenter-id/actions/runs/52467846185) passed the updated inspector with the installed Build Tools 37. Four local distribution cases passed, including the negative controls. Check the new main candidate before treating publication as complete.

### macOS build capacity and output targets · 30 December 2026

GitHub canceled the additional [Apple host acceptance job](https://github.com/Xarber/xcenter-id/actions/runs/52755620065) before allocating a runner. The [pull request checks](https://github.com/Xarber/xcenter-id/actions/runs/52755627972) passed. The same isolated Electron acceptance ran locally on Apple silicon. The Apple jobs now use the standard macOS 26 Intel runner to avoid the reported arm64 capacity constraint. Device and simulator apps explicitly target arm64. The desktop matrix still produces separate arm64 and x86_64 builds. Each job looks up CFBundleExecutable from its built product and requires the intended Mach-O slice with lipo before packaging or publishing. A runner allocation failure provides no evidence about the compiled product. Rerun the affected jobs for the same revision and verify the resulting receipts.

### Apple architecture checks for build 76

The [first production attempt](https://github.com/Xarber/xcenter-id/actions/runs/52766796677/job/163322929336) packaged the Apple silicon Mac app, then Xcode 26.6 treated the executable path after `-verify_arch` as a CPU name. That attempt cannot deliver a complete matrix. Both Mac and iOS use `scripts/verify-apple-binary.sh` with the executable first. Keep paths quoted and require each intended architecture. The macOS acceptance job exercises the same command with two thin objects, spaces in the filename and mismatched architectures. Code signing, executable validation, checksums and the common release receipt are separate checks. Do not mix assets from different revisions or advance an update feed for a partial candidate.
