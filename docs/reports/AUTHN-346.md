# AUTHN-346 development checkpoint

Development branch testing, based on 017b78f. SDK testing commit 23dc1d1. No release, installed update or production change.

- UADS §§21, 23, 42, 43. Focused API checks covered delegated list and metadata favorites, delegated mutation denial, ordinary text preview, owner mismatch, protected destination and DAV isolation. Combined dashboard, desktop and selected API tests passed 513 cases. This was before the final cache and UI edits. The subsequent API run passed 144 cases with one HEVC runtime test skipped. Counts overlap.
- SDK tests passed all 21 cases including headless Chrome using temporary links to existing OpenID and browser dependencies. The links were removed. The first run failed dependency resolution. No test tools were installed.
- Dashboard TypeScript passed after the update diagnostics changes. Rerun tests including the new protected tree cleanup case on resumption. UADS validation could not import Python jsonschema with either available interpreter tried. Use the existing CI validation environment.
- UADS §§22, 31, 32, 51. Installed offline startup, protected folder reset and transitions, reconnect and upload replay, AV artwork, Finder and installed OTA activation and rollback remain unverified. No full translation audit, end-to-end offline viewer acceptance or release gate pass yet.

## December 14 follow-up on testing

Dashboard typecheck and 76 dashboard tests passed, including stale tree cleanup, preview classification and expired or ambiguous transfer recovery. API tests passed 146 cases with one HEVC skip because the local decoder was unavailable. Tests include first-page PDF rendering, app library thumbnail access and archive receipts. The 420 desktop tests passed for the Finder changes. The iOS media patch applied twice to temporary copies and passed Swift parsing. This does not establish lock-screen behavior.

Rebuild the photo runtime with Poppler before deployment. Check installed playback, offline PDF cleanup, offline startup, secure folder reset, physical Finder import and signed OTA activation and rollback before marking verified.

The final checkpoint passed dashboard typecheck, 78 dashboard tests including two reset tests, and git diff whitespace validation. UADS source quality passed on [a0f0431](https://github.com/Xarber/xcenter-id/actions/runs/49310964584). The subsequent reset changes still need installed verification. All six account catalogs now require the English key set at typecheck time. Hardcoded strings outside the catalogs still need review.

## 17 December recovery

A transport timeout or temporary gateway outage during Files reset can restore ordinary cached reads within the active session lease. A denied or malformed confirmation never unlocks Files. Native dashboard reads recheck session identity and expiry after asynchronous disk access. The foreground retries a disconnected session every minute even when Wi-Fi state is unchanged, with a ten-second cancellation deadline. An offline device cannot learn about remote revocation until reconnect. Test a stalled reset, session switch during restore, then network recovery without changing interfaces on both mobile platforms. The dashboard suite passed 82 cases and TypeScript passed including the final read guard. Physical acceptance remains pending.

Read-only local previews now render CSV and TSV grids and Markdown slide decks on both dashboard targets. Files over 1 MiB use export. Large or irregular grids beyond the editor parser bounds and decks over 200 slides display as literal text. No formulas, markup or scripts are evaluated. Dashboard TypeScript and 84 tests passed. Verify the preview layout on installed clients.

Web startup now waits for an eligible cached profile on transport failure, including when the account service is unreachable but the network interface remains connected. Only GET me may probe while disconnected. A matching authenticated response allows ordinary requests again. A locked, expired or changed account cannot replay pending uploads through this path. Mail refreshes its list when connectivity changes without reinitializing the composer. Validate with a slow IndexedDB read, abrupt transport failure and reconnect under another account.

## 17 December 2026 · Offline reading

The dashboard can read previously opened mailbox views from the account cache without sending a read receipt or marking a message read while offline. Only UUID view routes qualify. Raw mail, attachments, search results and secure folder contents remain outside this cache. Permanent bulk deletion with a positive deletion count evicts the requested views on the initiating client. Changes on another device require reconnecting to discover. Revocation cannot recall copies already read offline.

Native dashboard JSON snapshots use Expo Crypto AES-GCM with a separate digest-derived key per account, random session token and path. The file bridge accepts a 36-hex-character filename and atomically installs the sealed snapshot. Legacy plaintext indexes and outbox entries remain readable until rewritten. Message views require a sealed entry. This covers JSON snapshots only and does not provide end-to-end account encryption.

Local dashboard TypeScript produced no diagnostics. All 88 dashboard tests passed including view eligibility, profile filtering and deletion path selection. Native crypto, offline recovery and reconnect on installed devices remain unverified.

Follow-up regression coverage brings the dashboard suite to 89 tests. A missing message (GET view returning 404) evicts the saved view, while transient service failures retain it. Eviction is best effort, and cached mailbox listings can still be stale.

The message cache now sequences deletion behind writes already in progress and drops writes from requests begun before deletion in the same JavaScript runtime. Another tab or device can still have an older snapshot. A failed disk write cannot stall the queue. TypeScript and 90 dashboard tests passed, including delayed response and storage failure cases.

### Ordinary directory indexing

The dashboard requests GET /account/files?view=offline-index after session restoration and reconnect. It walks ordinary children sequentially at 750 ms intervals, checks the returned account before saving, and cancels on session change. No user file body is requested. The API excludes protected trees even with an active unlock grant and refuses app and Finder access to this view. The per-runtime write queue orders protection purges after pending commits. Existing clients can keep using ordinary listings. Older servers lack indexOwner so background saves fail closed.

The index may be incomplete while refresh is underway or interrupted, for oversized snapshots (currently 1 MiB JSON limit), or when storage is unavailable. Protection changes made remotely require connectivity to discover. Do not promise instant remote erasure on a disconnected device. Test with an ordinary folder, locked sibling, removed file and account change during refresh. Confirm the original ordinary names remain available during an outage without unlocking protected content.

Dashboard TypeScript and 92 tests passed. 19 file API tests passed including denial to delegated clients and denial for the unlocked secure tree. Device and browser acceptance remain open.

### Saved viewer data

Keep Downloaded now requests the API's previewKind along with the managed offline descriptor. For Office sheets and slides, models, rasterized vectors, ZIP listings and app package details, it obtains the existing read-only renditions before checking the final descriptor. The encrypted rendition belongs to the account and file digest. Web stores it beside the ciphertext in IndexedDB. Native uses a sealed preview snapshot and checks the checksum when opening it. The original remains exportable. CSV, TSV and Markdown slides use local parsers.

Renditions are optional for older downloads, unsupported formats, failed requests, decks over 64 pages or sheets and serialized previews above roughly 1 MiB. Keep the file again after upgrading for new previews. Web and desktop consult actual dashboard connectivity when opening an offline copy. A working network adapter alone no longer forces an API request during a recognized outage. Dashboard typecheck, 95 dashboard tests and 19 file API tests passed. Installed app and browser rendering still need verification.

Read-only snapshots now include account activity, app backup lists and the account's own tracked items. Shared positions, alert subscriptions, grants and tracking history are excluded. Offline tracking suppresses external map links, polling, alert delivery and edits. The previously opened latest position remains sensitive and uses the same session-scoped encrypted snapshot as mailbox views. Account switching, local data removal and expiry must be included in device acceptance.

Installed Chrome with an isolated temporary profile passed scripts/check-offline-browser.mjs using the actual TypeScript storage modules, IndexedDB and Web Crypto with synthetic HTTP responses. Indexed a nested folder, retrieved original bytes and a second sheet without a network request during simulated API unavailability, rejected account mismatch and expired access and removed the protected tree. This tests browser storage, not full UI rendering. Dashboard tests passed 96 cases and TypeScript passed.

### AUTHN-337 static drawing previews

The vector picker and server recognize EPSF and ASCII DXF headers with matching extensions. DXF supports LINE and CIRCLE entities in the XY plane with a uniform stroke. EPS supports numeric bounding boxes and a small set of explicit path, width and color operators. Neither executes PostScript, follows links, loads CAD references nor evaluates macros. Generated numeric geometry passes the existing SVG sanitizer before scalable or PNG display. Complex AI/EPS programs, CAD blocks and unsupported entities require opening the original externally. Source editing remains SVG-only. All three vector tests passed including unsupported instructions and raster rendering.

### Interrupted offline upload confirmation

The shared upload queue retries a failed local confirmation read without repeating a potentially committed write. If publication remains uncertain, it retains payload chunks so a durable queue entry can still resume. A failed publication may leave orphan chunks until account cache removal. Replay rejects mismatched server receipts and offsets that cannot address a local block. The user must reconnect to finish uploads. Protected destinations remain excluded on the server.

On 17 December, dashboard TypeScript and 98 tests passed, including five queue cases. The installed Chrome check passed on temporary IndexedDB storage, including a simulated lost chunk response followed by replay from the same reservation. It also checked offline folders, saved workbook data, protection purge, owner changes, expiry and trusted key reopen/removal. These are isolated module exercises with synthetic transport. Real application cold starts and physical native replay remain unverified. The API suite passed 155 tests and skipped the HEVC runtime fixture. Desktop bundle and mobile update suites passed 395 tests. Source CI run 50098444611 passed on cd3d088 before the latest replay changes.

### 17 December · cached startup and reconnect

The installed service worker serves the public dashboard shell first on ordinary navigation, even while the network is slow. It leaves authentication continuations and sign-in requests to the network. The dashboard revalidates the session and can render saved display routes while refreshing. Account, authorization and file mutation checks still run separately. Native session startup and browser route checks have a 12-second deadline. Both dashboards can display the owner's saved tracked items in read-only mode.

Dashboard TypeScript and 99 tests passed. The installed Chrome exercise now installs the generated service worker with a synthetic shell, performs a new document navigation to Files with no usable origin page, decodes a cached profile image, reads saved activity, rejects mutations and privileged requests, and probes the session on simulated reconnect. This tests real worker and storage code, not rendering every React screen or an installed native build.

### Chunk cleanup recovery

Before publishing a queued upload or removing a completed row, the mobile and web outboxes record a transition in encrypted account storage. On the next queue operation, only chunks absent from a confirmed readable index are removed. A missing index blocks cleanup. This handles new interruptions. Unidentified leftovers predating this mechanism cannot safely be inferred from hashed cache filenames. TypeScript, 101 dashboard tests and the Chrome exercise passed.

### Saved library thumbnails

New Keep downloaded requests inside a folder can save a JPEG thumbnail up to 256 KiB encoded. A failed thumbnail leaves the original usable. The encrypted entry is checked against the file digest and expiry, and removed with the download. The saved photo grid retains the favorites filter. Unavailable entries stay disabled. Earlier downloads without thumbnails use a placeholder until downloaded again. The native grid no longer requests online previews when disconnected. TypeScript, 102 dashboard tests and the Chrome check including thumbnail storage and purge passed. Native and full visual verification remain pending.

### GLB viewer
Embedded geometry now carries metallic, roughness, emission and unlit factors. Normalized byte, unsigned short and floating vertex colors are averaged per triangle. Rotations use shortest-path spherical interpolation. The shared viewer can pause or restart playback. Flat directional lighting approximates highlights. This is a sampled preview without textures or skinning. Saved model JSON retains surface data on new downloads.

Node 24.14.0 passed 104 dashboard tests and 155 API tests with one skipped fixture. Dashboard type checking and the isolated Chrome offline exercise passed. Tests cover invalid color counts, material propagation, emission and highlights. Visual playback still needs device review.

### Native session probes
Cold start, foreground and reconnect now share a deadline even if cancellation never settles. A 401 or 403 on the active account check clears the visible account, invalidates the extension session and records an inactive entry with an expired offline lease. Network interruption alone does not revoke a session. The denial handler avoids deleting queued data. A later sign-in issuing a different token cannot automatically recover data sealed with the old token. Type checking and 106 dashboard tests passed including cancellation, deadlines and denial. Device behavior still needs verification.

### Editable text documents
LibraryViewer on web, desktop and native shares SlideEditor for .slides.md files. Select a slide, edit, duplicate or move it, or use Source for whole-document changes. Editing uses the existing draft and save checks. Slide separators normalize to three dashes. CSV and TSV grids can add rows or columns within the existing 40 by 12 editing limit. Tests cover blank rows, quotes, BOMs, CRLF and slide ordering. This does not enable binary Office editing. Type checking and 108 dashboard tests passed. API suite passed 156 with one skip.

Saved media now recognizes HEIF, TIFF, BMP, AIFF, M4B, CAF, AMR, audio WebM and Ogg variants. Local image and media decoding failures show the existing unavailable state while preserving the original. This adds routing, not codecs. Actual playback depends on platform support. Type checking and 109 dashboard tests passed, including type separation and invalid size handling.

## December 18 · AUTHN-353

The dashboard suite passed 110 tests and the desktop suite passed 420. Five DAV cases passed. A subsequent hosted CardDAV check parsed a real synthetic contact through the internal transport, and three release summary cases passed including the sentence fallback for 1.11.0. Dashboard type checking, Swift parsing and the isolated Chrome worker/storage exercise passed. This does not establish that release packages contain these changes. Validate device location permission, route restoration, download marks, photos, audio, video, preview-only actions, and cache expiry on installed clients. The browser check uses a synthetic transport. Native builds, live account linking and installed OTA activation remain separate.

### 18 December · Offline carousel and selection

The Files selection list now includes ordinary files independently of the photo viewer queue. Web, desktop and native use the gallery for saved photos and videos. Access still depends on the local copy and its expiry. Two queue tests cover standalone selection and offline filtering. The dashboard suite passed 113 tests, TypeScript passed and the isolated Chrome worker and storage checks passed. The mounted reconnect check in apps/dashboard/scripts/check-dashboard-reconnect.mjs is prepared but unrun. Installed platform behavior remains unverified.

### 19 December · AUTHN-346 and 353

Chrome mounted the Expo development dashboard on loopback with an isolated synthetic account. The reconnect script selected and saved three photos, paged offline, reloaded with the account service unavailable, reopened saved media and verified that reconnect preserved the selected photo and folder. All 14 regular sidebar routes opened online and offline. This exercise found uncached email verification and container settings requests. The corrected test passed, including display and disabling of the saved preference. It serves the app shell locally and exercises simulated API availability. The separate service worker check covers shell caching. Neither establishes physical-device behavior.

Dashboard type checking and 115 tests passed, including preview subscriptions, stale copies and preference filtering. Next verify native preview state, expiry, cancellation and repeated taps across real navigation transitions. UADS-PLAT-001 and UADS-QA-001 remain partially evidenced.

### 21 December · Music and Recordings

Fixed dropped checksums during native queue construction, saved recording selection, local metadata and lyrics reads, and expired thumbnail checks. Dashboard type checking and 152 tests passed, including stale downloads, recording playback and bounded metadata. The isolated Chrome storage and service-worker exercise read the synthetic song tags and lyrics with no network calls. The focused API run passed 23 account files and lyrics tests. These exercises do not certify system media controls, playback codecs or native lifecycle handling.

### 21 December · saved viewer pagination

Both clients use the live document page limits, UTF-8 byte accounting and a separate per-account preview budget. Dashboard type checking and all seven saved-preview tests passed including access to the 200th slide, drift refusal and replacement cost. A fresh Chrome profile exercised an encrypted 100-sheet copy through the final sheet without network reads, account isolation, expiry, outbox recovery, CSV editing and reconnect. Installed mobile persistence and memory pressure still need device checks.

### 21 December · replacement session

The earlier token replacement gap is addressed in source. Tests exercise full copy, interrupted publication and retry, disk failure, damaged chunks, concurrent enqueue, identity rejection and unknown commit outcomes. The full dashboard suite passed 164 tests and the dashboard type check and isolated browser storage test passed. Mobile OS secure storage interruption, account recovery on a physical device and transfer of a large real queue still require installed clients. The migration copies pending data only after authenticated identity equality. It never uses matching profile names as authorization.

## 26 December 2026 · Mail and Support

The dashboard type check and 199 tests passed on macOS, including long multilingual senders and previews, partial pages, filtering, move and flag updates, deletion and Support field selection. Both Chrome exercises passed. The service worker test recovered a custom mailbox and Support offline. The mounted dashboard navigated into Mail on a cold offline launch, selected a saved message and reconnected. These were synthetic fixtures. On-device encrypted storage, native backgrounding and cross-device mailbox refresh are unverified. See [retention and access boundaries](../OFFLINE_MUSIC.md#mail-and-support).

### 26 December · Desktop cold startup and downloads

On macOS, 427 Node cases passed, including unavailable discovery and a cold offline launch with a confirmed update, pending trial or damaged cache. Chrome passed offline navigation, mailbox, Support, bulk download and reconnect with the new route handling. The real 1.11.0 Mac shell accepted the production 1.14.0 signed dashboard, see [the separate receipt](queue-2026-12-25.md#1140-production-and-activation). The installed binary predates the new unreachable-server fallback.

Attempting an HTTPS-only network restriction on the isolated app prevented Chromium renderer initialization. The dependency-only local checkout did not include the Electron executable. Stopped the automatic fetch and added a manual source-quality macOS step with Electron 45.6.1 and the existing synthetic session suite instead. Do not disable browser isolation for this test.

### Streaming local copies

201 dashboard tests and type checking passed. SHA-256, chunk ordering, account and folder binding, truncation, cancellation of a pending reader, write failure, zeroed scratch space and space reservation exercised in Node. Chrome stored and reopened 33 MiB plus 57 bytes, checked the sealed descriptor and kept the previous complete copy after cancellation. Repeated the browser offline and reconnection paths successfully. On-device space exhaustion and native storage restoration are still unverified.

### Access renewal • 26 December 2026

On testing, `ef64b5d` and `56f9f2d` add [bounded revalidation](../OFFLINE_MUSIC.md#renewing-access-to-kept-downloads). A dispatcher review caught an unregistered route. The real HTTP fixture then found a missing digest before the first directory listing. The endpoint now reads the encrypted digest index directly and never loads file bodies. The 24 checks in `account-files`, `callback-activation` and `file-digests` passed, including denial of delegated and secure access. A missing digest or incomplete response cannot renew access.

Dashboard TypeScript and 216 tests passed, including failed session replacement, legacy descriptor migration, corruption and account isolation. Chrome with synthetic data passed worker relaunch, owner switching, interrupted 33 MiB replacement, renewal for old single-packet and current block formats, revocation, removal racing a delayed refresh, secure-folder purge, workbook and GLB viewers, and reminder replay. No production customer data was used. Native file protection, secure-storage binding, physical session renewal and upgrade of an installed desktop client still need matching binaries.

### Calendar, Contacts and Reminders • 26 December 2026

On testing, `735866a` and `e18da6c` use the normal dashboard forms with a first-party idempotent journal and [encrypted snapshots](../OFFLINE_MUSIC.md#calendar-contacts-and-reminders). The 26 focused HTTP and DAV tests exercised expired credentials, mismatched owners, repeated deliveries, conditional update, deletion and stale or changed operations. No cross-account resources appeared. A 20-entry client fixture requested 19 compact receipts and one full projection. A late conflict or missing final response retains affected local drafts. No additional delegated permissions are needed.

Mac dashboard type checking and 229 tests passed. The string audit found no untranslated literals across 142 screens. Chrome exercised English desktop and 375 px German forms and friend linking. Disconnected event, contact and reminder edits survived restart and synced on reconnect. An independent Chrome fixture read the 1,100th contact offline after caching a list over 1 MiB. Offline workbooks, CSV and GLB editing or interactions passed their existing browser checks. The native page reader was tested with Web Crypto in Node, including an initial byte order mark at a page boundary, truncation, changed order and interrupted writes. Native disk I/O, Expo encryption, device memory pressure and physical DAV-client changes during replay still require installed clients.

### 27 December · Concurrent offline initialization

Web and desktop share only the in-flight write-key operation for one account selection. Stored reads capture the listing and the key in one transaction. Writes recheck the account generation, session, stored epoch and optional expected version inside the commit. Neither a rejected key nor a reset triggers a plaintext fallback. The web and native adapters now use one list of edit journals, including reminders. The underlying reminder editor already limits each journal to 1 MiB.

In the isolated Chrome worker test, 25 simultaneous writes attempted 25 key additions before this change and one afterwards. The saved rows all reopened. Simulated key-storage refusal, account changes during key creation, clearing storage in a second window, a competing reminder edit and the previous offline checks passed. In a separate macOS WebKit harness the temporary store reported “Cannot store WebCrypto master key, error -60006” during key serialization, before any file body. A separate persistent rerun timed out. Its isolated test profile was removed. Neither result verifies a physical iPhone or Safari Private Browsing. Recheck a normal and a private Safari session with a disposable signed-in account before closing AUTHN-369.
