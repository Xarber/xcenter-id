# Active tasks

[Full ledger and original requests](TASKS_ARCHIVE.md). Append dated progress to the archive when updating this list. All IDs 001–353 occur in the archive. This is a working consolidation. Historical reconciliation is still in progress. Absence here does not establish verification.

## 21 December 2026 · Testing integration

[Review, tests and remaining verification](reports/testing-2026-12-21.md). PRs #19 and #20 merged in 2eb9fad and 06663d7. The failed production run was diagnosed as a lost iOS runner. No release retry, build, OTA or deployment in this batch.

- **354–358 · Verified in Chrome.** Directory operations, copy alignment, friend linking and tracked item flows passed with synthetic fixtures. 8728e5f and 1f0c642 add asynchronous DAV authentication, revocation checks, root discovery and collection tags. Next verify these with installed clients, including device keyboards, VoiceOver and TalkBack. Calendar recurrence expansion and incremental DAV sync remain open.
- **346 / 353 · In Progress.** 41e51c7 prevents stale drafts overwriting each other, binds replay to account and folder, and acknowledges identical retries. Chrome passed offline viewer and reconnect exercises. Next check installed native replay and audit remaining untranslated surfaces.
- **335–339 / 348 / 359 · In Progress.** 2556a80 and c5d92ef add DOCX/ODT text to live and saved previews. Verify device gestures and fullscreen playback, then finish the remaining format and editing gaps.
- **178 · In Progress.** 8b27ac5 verifies restored snapshot bytes before marking migration progress. The profile writer now requires an encryption key. Production ADP remains gated on trusted-device key custody, enrollment, recovery and migration tests. No production data was migrated.

## December 18 checkpoint

**AUTHN-352 · Verified preview artifacts.** All eight jobs succeeded on e5f302b. Four mobile and five desktop packages matched their SHA-256 receipts and source revision. See the [archive](TASKS_ARCHIVE.md) for workflow IDs. Device installation and OTA acceptance are separate.

## Next implementation batch

- **AUTHN-346 / 317 / 343–345 · In Progress.** [Current evidence](reports/AUTHN-346.md). 0e3cc23, bcbce5a, 300c1d9 and 04b7cbb add message invalidation, ordinary folder indexing, saved renditions and read-only sections. Repeat the mounted Chrome exercise on installed clients. Never cache secure contents. Finish offline read coverage, refresh indicators, queued upload recovery, avatar caching, translation audit and offline viewer support. User confirmed multi-file sharing and Notes keyboard.
- **AUTHN-348 / 335–339 · In Progress.** c4a08fb covers a static EPS and DXF subset. Audit all viewer types against the original format requirements, including rendered thumbnails, legacy Office editing, vectors, 3D materials and animation. Verify playback, video artwork and landscape on devices. Reconcile earlier IDs individually against source and later reports, especially 004–005, 071, 100, 155–168, 221 and 230. Keep sandbox disabled.
- **AUTHN-178 / 348 · In Progress.** 017e5bc and 7e239fa cover pairing, recovery and resumable copies in isolation. 2f7ef94 and 15d3b72 cover server metadata and a staging tool. Finish the [encryption inventory and production work](ADVANCED_DATA_PROTECTION.md), including native key storage, trusted enrollment, recovery UI, migration and broker integration. Preserve existing ciphertext.
- **AUTHN-348 / 340 · In Progress.** Check mobile and desktop publication, runtime compatibility, promotion, downgrade prevention and real rollback. Local Electron rollback passed with an earlier export. Recheck the current production cutover configuration before promotion. Live probes recorded in the archive. Activation and rollback still unverified. Validate [domain migration](SERVICE_DOMAINS.md) on isolated fixtures only. Finish local model fallback coverage.

## Implementation awaiting acceptance

- **AUTHN-342 / 348.** bf0d040, SDK 6ce588e. [Hosted DAV](DAV.md), integrated SDK reference, dates, lease host and legacy mail routing. Verify real friend links, grants and Internet Accounts. e8f63e0 adds one-line summaries. Test installed Apple and browser models and fallback.
- **AUTHN-347.** 3939033. Verify renamed archive import on mounted Finder including bytes and favorites.
- **AUTHN-349 · Verified by user.** b429428. User confirmed desktop placement and height. Additional display configurations have no separate evidence.
- **AUTHN-350.** 109600b. [Tracked items](TRACKED_ITEMS.md). Verify real consent, sharing, maps, push and scheduled alerts on installed clients.
- **AUTHN-311–316 / 328 / 330 / 332–334 / 341.** Verify Finder writes, playback, reverse grants, SDK integrations, release gates, distribution sources, icon and installed updates. Pair all builds with exact production source. No promotion until ready.
- **AUTHN-351 · Deferred by request.** Future consensual location sharing with optional source device, profile, timestamp, timed hiding and bookmarks.
- **AUTHN-353 · In Progress.** Bring offline file previews and controls in line with the online experience, including bulk and viewer-menu downloads, persistent download icons and inline circular progress, cached app artwork, and preserving the current route on reconnect. Redesign tracked items as a dedicated X-Center ID page with consistent centered iconography and an interactive map plus confirmed **Mark as here** location capture; assess a safe, consent-based Bluetooth/device integration for automatic item updates. Repair friend/contact linking, explain “Synced contact,” align its action, make the address-book picker work, and support only one address book. Correct changelog-summary availability messaging and display the full changelog entries plus a separate concise generated summary. See the [full request and acceptance details](TASKS_ARCHIVE.md). **Next action** — check the new map and location bridges in native builds, compare offline photo and other previews with their online viewers, finish action parity and test real contact linking. See [December evidence](reports/AUTHN-346.md). Dependencies: AUTHN-346, AUTHN-350, AUTHN-342/348.

### 17 December 2026 21:19 UTC · Older backlog

- AUTHN-346/317/343–345. 0a752a2, 5033bed, 4b8b482, 1c9e3af and 129129a cover cached routes, avatar, tracked item reads, upload cleanup, saved thumbnails, additional media types and native reconnect denial. Chrome passed isolated storage, navigation and simulated replay. Full React route and physical acceptance remain open. Check older unjournaled chunks and recovery across token replacement without deleting uploads.
- AUTHN-348/335–339. 13d6f88 and 9087467 add GLB lighting, vertex colors, rotation playback and text document editors. Binary Office, texture and skinning support remain open. Dashboard type checking and 109 tests passed. API suite passed 156 with one skip before the latest feed and copy changes.
- AUTHN-178/348. 664c004 and 9009ab6 add bounded pilot rotation and HTTP copy transport. Seven vault tests passed including 112,000 bytes restored after rotation. No production enrollment or live data migration.
- AUTHN-340/348. 7efa47f isolates the stable feed. 361 targeted tests passed. Local macOS Electron accepted a signed update and rolled back a broken update with the existing December 10 export. Public revision 8985936f009db9229cf8d4c96aca6d48d081635d. The reported iOS runtime still returned 204. CI 50159913195 passed. No build, promotion, release or production change.

### 17 December 2026 21:21 UTC · UADS §0 checkpoint

Five-hour window at 9% remaining. Reset 18 December 01:55:35 UTC (02:55:35 Rome). Weekly limit ignored by request. Unsigned testing through eeb5c62 passed GitHub source quality 50160307913. Final API run passed 157 with one HEVC skip. No Android device was attached. Xcode-beta points to an unavailable volume and Command Line Tools lacks simctl and devicectl. No SDK installation or Xcode changes. No builds, deployment or promotion.

Next resume AUTHN-346 in pending-uploads.ts. Exercise a short source read before journal publication, verify exact decoded length, interrupted writes, and retry without duplicates. Then exercise mounted dashboard cold starts, offline sidebar routes and reconnect before remaining viewers, production protection and OTA work. Keep the existing deployment paired with its binaries until the build gate is met.

### 18 December 2026 · Deployment request checkpoint

User requested push, production deployment and all builds. `testing` HEAD 784d3bcbbd150fe4108e2286a9f0a6a6cbbf894c matches origin. No new code changes to push. Five-hour usage 7% remaining, below UADS §0 pause threshold. Production deployment/build also blocked by release gate: `docs/RELEASES.md` says production activation and installer publication are pending protected production deployment environment and scoped appliance route. `production-preflight.yml` requires a successful candidate from `main`; current revision is on `testing`. No deployment, promotion or builds started.

Next action after five-hour reset: reconcile active queue and production cutover prerequisites. Complete authorized independent development, then prepare a release candidate through the established main workflow only after the stable promotion criteria and production route are available. Pair native/desktop builds with the same revision's production web/API deployment and verify live revision before publishing.

### 18 December 2026 · AUTHN-346 / 352 / 353 · Partially completed

UADS §0 five-hour checkpoint at 8% remaining, resets 18 December 10:53:47 UTC (11:53:47 Rome). Weekly 71% remaining, resets 25 December 00:49:54 UTC. No reset used. The previous override was deployment/build only.

Unsigned testing commits a9cf48f, 9ca4438, ae81869 and 1381253 cover upload block integrity, reconnect navigation, local media controls, download actions and progress, app icon caching, hosted contact choices, sentence summaries and the Items page with location capture. Dashboard TypeScript, Chrome isolated offline exercise, 110 dashboard and 420 desktop tests passed. Follow-up summary and hosted contact cases passed. Swift syntax passed. No device build or deployment for these changes. Desktop windowing accepted by user. New preview formats await user testing.

Next resume AUTHN-346/353 with actual dashboard reconnect and offline photo carousel parity. Check the native preview download action across navigation and repeated taps, folder and account changes, and saved media with no network. Exercise the new /items page, native permission bridges and map, actual friend linking, model summaries and remaining translation work. Bluetooth connector feasibility only. Continue the existing older viewer, ADP and OTA backlog. Synchronize version, build number, changelog, SDK and skill before paired deployment/build.

AUTHN-352 previous e5f302b native run 50170856377 and desktop run 50170856730 succeeded. Downloaded all eight installer artifact groups and checked source receipts and SHA-256 for nine packages. No physical installation or OTA activation implied.

### 18 December 2026 · AUTHN-346 / 353 · Partially completed

UADS §0 five-hour checkpoint at 9% remaining, resets 18 December 15:54:23 UTC (16:54:23 Rome). Weekly 56% remaining, resets 25 December 00:49:54 UTC. No reset used.

Unsigned testing commit fe20803 restores regular folder selection on web and desktop and reuses the gallery for downloaded photos and videos across platforms. Dashboard TypeScript, 113 tests and isolated Chrome offline checks passed. See reports/AUTHN-346.md. Local server stopped. No deployment or builds.

Next start the dashboard Expo web development server on localhost port 8137 and run `node apps/dashboard/scripts/check-dashboard-reconnect.mjs` from the repository root. Verify the open folder and photo survive network recovery. Check native download state across navigation and repeated taps, then resume the preceding queue including viewer coverage, Items, contacts, summaries, translations, ADP, OTA and paired release preparation.

### 19 December 2026 · AUTHN-346 / 353 / 348 / 178 / 340 · In Progress

- 124091e passed the Chrome synthetic cold start, all 14 regular sidebar routes online and offline, settings, bulk downloads, offline photo navigation and reconnect. Dashboard typecheck and 115 tests passed. No native acceptance implied. See reports/AUTHN-346.md.
- dd3c702 adds GLB joint animation and approximate embedded texture colors. All 12 focused viewer tests passed. API suite at this step passed 159 with a skipped HEVC fixture. Legacy binary editing, high-detail rendering and real-device tests remain.
- 7b7f126 and 3910b61 cover signed staged rotation and confirmed lost-device writer recovery. All 12 focused vault tests passed including concurrent mutation, permission loss, expiry, retry and lost acknowledgment. GitHub source quality passed for 3910b61 (50466399514). No production enrollment or migration.
- ba3c803 adds read-only OTA verification. 361 update tests and the isolated domain change check passed. **Live feed comparison failed.** Public web e5f302b, signed desktop b9bb02d (37 assets verified), both installed e5f302b mobile runtimes returned 204. No new builds, OTA activation, production change or promotion. See RELEASES.md.

### 19 December 2026 · AUTHN-348 / 353 · Partially completed

UADS §0 five-hour checkpoint at 9% remaining, reset 19 December 11:20:17 UTC (12:20:17 Rome). Weekly 26% remaining, reset 23 December 19:05:55 UTC. Weekly threshold waived by user for this assignment. No reset used.

Unsigned testing b0482a2 updates the web model cache when the full notes change and bounds long skipped-version input. Dashboard typecheck and four focused summary tests passed. Actual local model generation remains unverified. No new builds or deployment.

Next run the isolated dashboard exercise for the /items page and single-address-book contact linking with synthetic fixtures. Cover the unavailable-model and skipped-release summary paths in the mounted dashboard and real model availability where supported. Continue the open viewer, translation, offline, native protection, queue audit and device work above. Recheck the appliance feed inventory after the SSH timeouts. Do not mix the old native runtime with new native modules. Synchronize version, changelog, SDK and skill before paired builds and deployment.

### 19 December 2026 · AUTHN-353 / 346 · Contributor checkpoint · Partially completed

Contributed by CapyGamesXD with Claude Code, on branch `claude/items-contacts-summary-checks`. No builds, deployment or promotion.

- New `apps/dashboard/scripts/check-items-contacts.mjs` covers /items in isolated Chrome. 23 steps passed: Mark as here confirmation, a single foreground location request, the opt-in OpenStreetMap preview, save, denied location, clear, history, and an offline read-only view that excludes friends' items and makes no requests. It also covers single-address-book contact linking: only the first book is read, duplicates are disabled, and link, unlink and the empty-book message work.
- New `apps/dashboard/scripts/check-release-summary.mjs` covers skipped-release summaries (1.10.0 → 1.11.0). 15 steps passed with no model, an unavailable model, a failing model and a working model, plus the What's new dialog. None showed a misleading model message next to a usable summary. `--native` reports this Chrome's own model: in headless Chrome 158, `Summarizer.availability()` never resolved, so the release-notes sentence stayed visible and the button stayed on "Summarizing…". Actual local model generation remains unverified.
- 20 tracked-item location, sharing and alert strings now come from the locale catalog in all six languages, with a placeholder-preserving test.
- Contact linking names the address book in use and says when others are ignored (web and native).
- Dashboard typecheck passed, 117 tests passed, and `check-dashboard-reconnect.mjs` still passes.

Next: native acceptance for map and location bridges and native contact-link text, and a real CardDAV server. The "Synced contact" wording from the request no longer exists in source; confirm whether the current "Link to X-Center contact" copy satisfies it.

### 19 December 2026 · AUTHN-353 · Changelog presentation · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code, on branch `claude/changelog-friends-polish` (stacked on `claude/items-contacts-summary-checks`). No builds, deployment or promotion.

- What's new (web and native) now shows **Full changelog** (title and sentence per change), then **Summary changelog** (one sentence), in that order at every width. When skipped releases have more than the three highlights, the list is titled **Highlights** and says how many changes are in the full changelog. The dialog button reads **Read all changes**. The new `announcementCoverage` in `release-info.ts` has a unit test.
- Web summaries stop waiting after 10 seconds when `Summarizer.availability()` never answers, and keep the release-notes sentence. This was seen in headless Chrome 158.
- `check-release-summary.mjs` now passes 18 steps, including the silent-model case and the dialog headings. Dashboard typecheck passed, 118 tests passed, and `check-items-contacts.mjs` and `check-dashboard-reconnect.mjs` pass. Desktop and 375 px web screenshots were reviewed for skipped (1.10.0) and single (1.10.2) upgrades.
- Friend contact linking needed no change: "Synced contact" became "Link to X-Center contact", with an explanation, in 9ca4438, and the action already sits beside **Remove friend** on web and native.

Not verified: native What's new layout on devices, and real browser model output.

### 19 December 2026 · AUTHN-353 / 346 · Capy PR review

Merged #2 (`aa0a5b5`) and #3 (`76852db`) into `testing`. The review fix in `841a65d` counts omitted fixes as well as features. The upgrade from 1.10.2 to 1.11.0 shows three highlights and points to two more changes in the full notes.

Dashboard type checking and 119 tests passed. Isolated Chrome checks passed for tracked items and contacts (23), release summaries (18, with simulated model responses), and offline reconnect. GitHub runs [50490039220](https://github.com/Xarber/xcenter-id/actions/runs/50490039220) and [50491727344](https://github.com/Xarber/xcenter-id/actions/runs/50491727344) passed API, dashboard and desktop checks. Device layout, live CardDAV and actual on-device model output still need verification. No application builds or production deployment were started for this review.

### 19 December 2026 · AUTHN-353 / 346 · Tracked items page and translation audit · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code, on branch `claude/items-page-and-queue`, based on `testing` after #2 and #3. No builds, deployment or promotion.

- **Tracked items layout.** The page (web and native share `TrackedItems.tsx`) now uses separate cards like the other account pages: **Your items** (with Add item), **Shared with you**, **Account notifications** and **Access across apps**.
  - The duplicate inner "Tracked items" heading is gone.
  - Each item row has a centred, tinted icon tile and a battery badge that turns red at 20% or below.
  - The editor is titled **New item** or **Edit item**.
  - The compact home shortcut uses the same icon tile.
  - `check-items-contacts.mjs` adds three layout steps (26 in total) and passes.
- **Translation audit.** New `apps/dashboard/scripts/audit-untranslated.mjs` lists user-facing English that bypasses the locale catalog. Results and a suggested order are in `docs/reports/TRANSLATION_AUDIT.md`: 2245 strings in 103 of 125 screens before this change, 2188 in 99 after.
- **Translated in all six languages:** the web Friends page, contact linking (web and native), the on-device contact link, and the Tracked items and Friends page titles. The sidebar "Tracked items" entry was always English because its page id didn't match the catalog key; it now translates. All new keys are covered by `account-locale.test.mjs`. Italian was reviewed by screenshot on /friends and /items.
- Dashboard typecheck passed, 119 tests passed, `validate-uads.py` passed, and `check-items-contacts`, `check-release-summary` and `check-dashboard-reconnect` pass. Desktop and 375 px web screenshots were reviewed.

Not verified: the native tracked-items layout on devices, and native translations on devices. Translations were written without review by native speakers.

### 19 December 2026 · AUTHN-346 · App shell translations · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code, on branch `claude/translate-app-shell` (stacked on `claude/items-page-and-queue`). No builds, deployment or promotion.

- **Translated into all six languages (web):** the sign-in screen and its email and passkey steps, connection and sign-in errors, page titles and summaries, the top bar, sidebar and tab bar, the account-locked, Finder and device sign-in screens, the Settings page, and the language and theme pickers. Page titles are now getters, so they follow a language change made after load.
- **Translated (phone app, `App.tsx`):** the shell's dialogs, errors, the theme and language pickers (which now show "Light" or "Dark" rather than the raw setting value), account deletion, and the Internet Accounts and Support entries.
- **Fix:** at phone width the sign-in header's documentation link touched the logo, in English as well. It now keeps a gap and wraps with hyphenation.
- Not translated yet: passkey management, the introduction slides and developer tools in the same files. Counts are in `docs/reports/TRANSLATION_AUDIT.md` (2188 → 2035).
- Dashboard typecheck passed, 119 tests passed (the translation test now covers about 145 more keys), `validate-uads.py` passed, and `check-items-contacts`, `check-release-summary` and `check-dashboard-reconnect` pass. Italian was reviewed by screenshot on sign-in, Settings, /friends and /items; German on sign-in and Settings at 375 px.

Not verified: the phone app on devices. Translations were written without review by native speakers.

### 19 December 2026 · AUTHN-353 / 346 · Offline viewers match online viewers · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code, on branch `claude/offline-viewers` (stacked on `claude/translate-app-shell`). No builds, deployment or promotion.

- **Same viewer offline.** Offline library folders, and library files opened from ordinary folders, now use the online `LibraryViewer` on web, iOS and Android instead of the reduced offline preview. A shared module (`offline-viewer-reads.ts`) answers the viewer's reads from the verified encrypted download: text, worksheet and slide pages, vector rasters, archive listings, app details and thumbnails. Audio and PDFs open from the saved copy. CSV/TSV worksheets and Markdown decks use a port of the account API's parser, so offline tables match online ones.
- **Edits sync once online.** Notes, code, CSV/TSV and Markdown decks can be edited offline. Saves go to an encrypted queue in the offline store (`pending-edits.ts`) and are sent on reconnect with the checksum the edit started from. If the file changed or was removed meanwhile, the offline text is uploaded beside it as "name (offline copy)" instead of overwriting.
- Rename, move, share, delete and favorites stay unavailable offline. Files that weren't downloaded show "Download this file while connected to open this view offline."
- Dashboard typecheck passed and 131 tests passed (12 new). New `check-offline-viewers.mjs` downloads a spreadsheet library in Chrome, requires identical worksheet and CSV tables offline with no account requests, edits the CSV offline and requires exactly one sync with the original checksum. `check-dashboard-reconnect`, `check-items-contacts` and `check-release-summary` still pass.

Not verified: the native viewer offline on devices (typechecked only), offline music in the native library viewer, and the conflict-copy path against the real API.

Review fixes (same branch):
- Offline text edits now follow the server's folder rule. Only Notes, Code, Vector, Spreadsheet and Presentation libraries queue them. Before, editing a `.txt` from an ordinary folder offline always ended up as an "(offline copy)" file.
- Edits that can never apply no longer retry forever. A 422 (text no longer suits the file) becomes a copy, and a copy whose folder was removed goes to the top level.
- Offline list thumbnails come from the saved JPEG, so opening a library offline no longer decrypts every downloaded file into memory.
- On web, a library without a verified offline source falls back to the plain list, as native already did.
- A copy of `.env` is now named `.env (offline copy)`.
- Dashboard: 133 tests pass. `check-offline-viewers` and `check-dashboard-reconnect` pass.
- Known limits, not fixed:
  - A viewer left open across a reconnect keeps its checksum, so its next save may report a change and keep a copy.
  - SVG previews refresh only after sync.
  - Offline copies are not refreshed after a successful sync.
### 19 December 2026 · UI polish of newer features · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code, on branch `claude/ui-polish` (stacked on `claude/offline-viewers`). No builds, deployment or promotion.

- **Friends on phones.** Friend rows wrap their actions below the name instead of squeezing the username into one letter per line at 375 px.
- **Viewer toolbar.** "Keep downloaded" uses a drive icon so it no longer looks the same as "Download" (viewer toolbar and selection bar).
- **Worksheets.** The row-number column only takes the width it needs.
- **Tracked items.** Rows show when the item was last updated ("1 hour ago", "yesterday") next to the app name, in the account's language.
- Dashboard typecheck passed, 131 tests passed, `check-items-contacts` and `check-offline-viewers` pass. Checked by screenshot at 1400 px and 375 px.

Not verified: native screens on devices (tracked items change is shared, typechecked only).

### 19 December 2026 · AUTHN-346 · Translation batch 3 · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code, on branch `claude/translate-viewers-passkeys` (stacked on `claude/ui-polish`). No builds, deployment or promotion.

- **Passkey management (web and phone):** the passkey list, rename and remove (with the password manager messages), Add passkey, and the email sign-in code and send-email options with their sign-in address picker. The passkey cleanup page (`/passkey-cleanup`) is translated too.
- **Introduction slides (web and phone):** slide titles and text (now getters in `introduction.ts`, so they follow a language change), "Step 1 of 4", Skip and Open app.
- **File viewers:** `LibraryViewer.web.tsx` and `LibraryViewer.tsx`, covering the toolbar, player controls, empty and loading states, notes and recordings, archive, vector and app package views, and error messages. Library type names from `libraryLabel` are translated as well, so file lists and upload buttons that show them change too. Inside a sentence, German keeps the noun's capital letter.
- 197 new keys in all six languages. The translation test covers 189 of them. The other 8 legitimately match English in one language (for example "Passkeys" in German and "Volume" in Italian).
- Audit: 2035 → 1822 strings, 98 → 96 screens. Details are in `docs/reports/TRANSLATION_AUDIT.md`.
- Dashboard typecheck passed and 132 tests passed. `check-items-contacts` and `check-offline-viewers` pass in Chrome against a local Expo web server.

Not verified: translated screens were not reviewed by screenshot, and the phone app was not run on devices (typechecked only). Translations were not reviewed by native speakers.

### 19 December 2026 · AUTHN-346 · Translation batch 4 · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code, on branch `claude/translate-files-page` (stacked on `claude/translate-viewers-passkeys`). No builds, deployment or promotion.

- **Web Files page (`AccountSections.web.tsx`):** "Your private files", the folder path, Select, Select All and the selection bar, upload and library buttons, New folder, folder and file actions and their labels, the long-press menu, rename, share and move dialogs, the photo viewer and its action panel, empty states, and status and error messages. The storage summary (Data usage) and its category names are translated on web.
- **Inside the file browser:** the destination picker (web and phone), spreadsheet and presentation previews (`LibraryDocument.web.tsx` and `LibraryDocument.tsx`), saved offline photos, download marks, partial results from bulk actions, offline download errors, and the Cancel and Confirm buttons of the shared confirm dialog.
- **Same file, other sections:** Signed-in devices and Authorized apps. The administration section is left in English.
- 150 new keys in all six languages. The translation test covers 143 of them. The other 7 legitimately match English in one language (for example "Video" in Italian and German, "Slide" in Portuguese).
- Audit: 1822 → 1642 strings, 96 → 90 screens. Details are in `docs/reports/TRANSLATION_AUDIT.md`.
- Dashboard typecheck passed and 133 tests passed. `check-items-contacts` and `check-offline-viewers` pass in Chrome against a local Expo web server.

Not verified: translated screens were not reviewed by screenshot, and the phone components (destination picker, document preview) were typechecked only. Translations were not reviewed by native speakers.

### 19 December 2026 · AUTHN-346 · Offline edits after reconnecting · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code, on branch `claude/offline-sync-polish` (stacked on `claude/translate-files-page`). No builds, deployment or promotion. This fixes the three known limits listed in the offline viewers checkpoint above.

- **A viewer left open across a reconnect.** `flushEdits` now reports which edits the server applied, and open viewers (web and phone) hear about it through `offline-edit-events.ts`. If the server now holds exactly the text on screen, the viewer takes the new checksum. Its next save goes through instead of being reported as a change, and an unsaved draft is kept. A file that changed some other way keeps the old checksum, so the next save still asks the user to open the current version.
- **Kept downloads stay current.** Kept files are downloaded again on the next sync when:
  - an offline edit has synced;
  - a folder listing shows a newer version of the file (after an online save, or a change made on another device).

  Before, the next offline visit showed the old text, and editing it produced an "(offline copy)". The logic is in `offline-copy-refresh.ts` and is shared by web and phone. Download lists on both platforms reload after a refresh. Without that, the phone would refuse to open a refreshed copy offline, because its stored checksum would no longer match. A download that fails is retried on the next two syncs and then given up until the file changes again, so a copy that no longer fits in offline storage isn't downloaded every minute. On phones, the refresh waits while the user's own download is running. Only file downloads are compared, because music can be stored as a transcoded copy.
- **SVG previews.** After an offline edit, an SVG shows "This preview updates after your offline edit syncs." instead of the old drawing. The saved preview is a raster image made before the edit, and offline viewing still never renders saved markup.
- **Translations.** "This action needs an internet connection.", "Open this page while connected…" and "Download this file while connected…" are now in all six account catalogs, along with the new SVG message.
- **Checks:**
  - The dashboard type check passed. 140 tests pass, with both the default and the `de_DE` locale.
  - `check-offline-viewers` now applies each edit on its mock server. It then requires that the still-open viewer saves again with the synced checksum, that the kept copy is downloaded again, and that the next offline visit shows the synced text. With either fix disabled, the check fails at that step.
  - `check-dashboard-reconnect` passes.

Not verified: the phone viewers and native kept-copy refresh on devices (type-checked and unit-tested only).

Still not handled:
- Two tabs editing the same file offline.
- Safari without `navigator.locks`.
- On phones, pending edits are tied to the sign-in token.

### 19 December 2026 · AUTHN-346 · Translation batch 5 · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code, on branch `claude/offline-sync-polish`. No builds, deployment or promotion.

- **Phone screens (`NativeSections.tsx`):** Files and libraries (toolbar, selection bar, secure folder PIN and passphrase dialogs, folder menu, move, rename and share sheets, upload rows and the photo viewer), plus the other sections in the same file: profile and username change, devices, apps and permissions, data usage, friends, administration (username and support requests) and Mail.
- 195 new `nf*` keys in all six languages, and 114 existing keys reused (mostly `fi*`, `lv*`, `fr*`, `ca*`, `dv*` and `cancel`). The translation test covers 192 of the new keys. The other 3 legitimately match English in one language ("Passkey" in Italian and German, "Filter" and "Administrator" in German).
- Left in English on purpose: the file action names in the long-press menu (Select, Rename, Share, Move, Delete) and the photo viewer's "Delete photo" and "Unfavorite" button labels, because the code compares them with `===` or uses them as icon keys. Also left: the "PIN" choice, "Re:"/"Fwd:" prefixes and the quoted "wrote:" line, and thrown error messages.
- Audit: 1642 → 1414 strings, 90 → 89 screens. `NativeSections.tsx` now reports 0.
- Dashboard typecheck passed. 141 tests pass, with both the default and the `de_DE` locale.

Not verified: native screens on devices (typechecked only). Translations were not reviewed by native speakers.
### 19 December 2026 · AUTHN-348 / 336–339 · Legacy Office and Keynote previews · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code, on branch `claude/legacy-office-viewers` (based on `testing`). No builds, deployment or promotion.

- **Excel 97–2003 (`.xls`).** New `services/api/legacy-office.mjs` reads the Compound File container and BIFF8 worksheets: shared strings (including UTF-16 runs split across CONTINUE records), numbers, RK and MULRK values, cached formula results, booleans and errors. Hidden sheets are skipped and the 200 × 40 limit matches XLSX. Encrypted and Excel 5.0 files are refused.
- **PowerPoint 97–2003 (`.ppt`, `.pps`).** Slide text in slide order, from both the outline list and text drawn in slide shapes, plus the slide aspect ratio.
- **Keynote (`.key`).** Shown as a one-slide preview of the image Keynote saves inside each document. Keynote's slide data format is undocumented, so other slides are not shown.
- Container chains are bounded and checked for loops. `.ppt` and `.pps` are now accepted by presentation libraries.
- API suite: 166 passed, 1 skipped (the usual HEVC fixture). Dashboard typecheck and 119 tests passed. New `legacy-office.test.mjs` uses a LibreOffice-made `.xls` fixture plus generated `.ppt`, `.xls` and Keynote packages.

Not verified: files saved by Microsoft Office itself (fixtures came from LibreOffice and a generator), and the previews in the installed apps.

Review fixes (same branch):
- Negative decimal numbers stored as RK or MULRK (for example -1.5) no longer stop a whole `.xls` from previewing.
- Compound files must use the standard 64-byte mini sectors and 4096-byte cutoff. Sector chains stop at the stream's declared size and refuse revisited sectors, so a crafted file can no longer expand into gigabytes.
- Workbook records are read lazily with a record budget. A 6 MB stream of empty records now takes 65 MB of memory instead of 367 MB.
- Short cell records are skipped instead of failing the sheet.
- PowerPoint slide text is de-duplicated with a set and stops at 100 paragraphs. Before, de-duplication grew quadratically with the number of text atoms.
- The dashboard file picker for presentation libraries now offers `.key`.
- API suite passes, with 6 legacy Office tests.
- Not addressed: presentations saved with PowerPoint's "fast save" may list a slide twice.
### 19 December 2026 · Advanced Data Protection · Data inventory (step 1) · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code, on branch `claude/adp-inventory`. Documentation only: no code, keys, data, builds or deployment changed.

- `docs/reports/ADP_DATA_INVENTORY.md` lists every table the API stores across 9 SQLite files, which columns are encrypted and with which key, and what each means for ADP.
- Main gaps found:
  - Secure folders use the same files key as other files, so the PIN or passkey only gates access.
  - Email addresses are stored in plaintext.
  - Imported lyrics and hosted DAV objects keep unkeyed SHA-256 hashes of their content.
  - Server keys are plain config values with no key ids or rotation.
  - Profiles are written in plaintext when `profileKey` is missing.
- Spot-checked against the code: secure folder keys, lyrics digests and DAV ETags.

Not reviewed: production config file locations, whether the mail and identity `storageKey` values match, how many legacy plaintext rows exist, logs and the temporary-file mount.
### 19 December 2026 · AUTHN-335 · Real app package details · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code, on branch `claude/app-package-metadata`. No builds, deployment or promotion.

- **iOS and macOS.** Most real IPAs use a binary `Info.plist` and Apple-optimized (CgBI) PNG icons, which the Apps preview could not read. `app-metadata.mjs` adds bounded readers for binary and XML property lists, CgBI PNGs, `CFBundleIcons` and macOS ICNS icons.
- **Android.** APK and AAB previews showed only the CPU architectures. They now read the manifest and resource table (binary XML for APKs, aapt2 protocol buffers for app bundles) for the app name, package name and version, and show the launcher icon, including adaptive icons.
- Checked on two real open-source APKs from F-Droid (Binary Eye and Bubble): correct name, package, version and icon. These APKs are not committed.
- API suite: 169 pass, 1 skipped (HEVC). 8 new tests cover binary plists, plist cycles, CgBI colour conversion, IPA and macOS icons, APK and AAB resource resolution, adaptive icon layers, and randomised malformed input.

Not verified: a real IPA or AAB (synthetic fixtures only; the AAB field numbers follow aapt2's `Resources.proto`), and the dashboard viewer with these fields on devices.

Review fixes (same branch):
- Binary plists decode each shared object once and have a 2 MB decoded budget. A 115 KB plist that referenced one 64 KB string 49,000 times used to take about 3 GB of memory.
- XML plists strip comments, processing instructions and the doctype in one linear pass. Unclosed markers used to take up to 11 s on a 256 KB `Info.plist`.
- `resources.arsc` type chunks must hold their own offset table, and the table has a total entry budget. Thousands of tiny chunks used to take seconds to minutes.
- Short `#rgb`/`#argb` colours in app bundles are read.
- API suite: 170 pass, 1 skipped (HEVC). A new test replays the three crafted inputs with a 1-second limit. The two F-Droid APKs still show the right name, version and icon.

### 19 December 2026 · AUTHN-335 · Installer metadata · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code, on branch `claude/installer-metadata` (stacked on `claude/app-package-metadata`). No builds, deployment or promotion.

Before, the Apps library showed only the platform, format and architecture for installers that are not ZIP archives. It now shows name, version, developer, description and icon where the format stores them (`services/api/installer-metadata.mjs`):
- **Windows programs (`.exe`).**
  - Name, version, company and description come from the version resource. Files with no version strings fall back to the numeric version.
  - The largest icon is shown. Both PNG icons and classic bitmap icons (1/4/8/24/32-bit, with the transparency mask) are supported.
- **Debian packages (`.deb`).**
  - Package, version, maintainer (name only), summary and architecture come from the control file.
  - The control archive can be compressed with gzip, zstd or xz, or not compressed. Node has no xz decoder, so a small LZMA2 decoder was added (`xz-decode.mjs`). Its output is capped at 4 MB.
- **RPM packages (`.rpm`).** Name, version-release, vendor or packager, summary and architecture come from the package header.
- **macOS installer packages (`.pkg`).**
  - Product archives use the Distribution file: title, identifier, version and host architectures. When packages only declare a placeholder version of 0, the version is taken from the app bundle the package installs.
  - Component packages use PackageInfo.
- **Large files.** Files over the 32 MB preview limit are read from their first 8 MB. A `.pkg` keeps its Distribution file at the end, so the transfer store can now return just a byte range (`readRange`), decrypting only the 512 KB chunks that hold it.

Checked against real files:
- **Windows (`.exe`):** a launcher from Python's packaging tools, and 7-Zip, NuGet, Squirrel, rcedit and signtool from the npm package `electron-winstaller`. Two of these carry icons (8-bit palette and 32-bit alpha), and both rendered correctly.
- **Debian (`.deb`):** Ubuntu's `hello` (zstd), and test packages built with `dpkg-deb` using xz, gzip and no compression.
- **RPM:** Fedora 43's `hello`.
- **macOS (`.pkg`):** the Node.js 22.12 and Python 3.13.1 installers. Only the start of each file and its Distribution file were downloaded, as byte ranges, which exercises the large-file path.
- **xz:** output matches Python's `lzma` byte for byte, including raw (uncompressed) chunks and unusual LZMA settings. 3000 corrupted streams all fail with an ordinary error within 60 ms.

Tests:
- The new tests build synthetic EXE, RPM, DEB and xar files in code, so no third-party binaries are added to the repository. The fixtures are two small xz files and a demo `.deb`.
- They also check that a self-referencing resource directory ends quickly, and that byte-range reads work across chunk boundaries.
- An independent review found three crafted inputs that blocked the server for seconds to minutes. All three are fixed, and the attacks are now in the tests with a time limit:
  - RPM headers that repeat one tag 65,536 times over a store with no string terminator;
  - unclosed tags that made the `.pkg` regexes rescan the document;
  - xz streams made of thousands of one-byte chunks.

  The fixes:
  - each RPM tag is read once, from at most 4 KB;
  - `.pkg` tags are found with `indexOf`, and each block is capped;
  - xz streams are limited to 4096 chunks.

  Icon decoding is capped at 16 attempts per file, and a file replaced during the read only loses its details. All the attacks now finish within 140 ms in total.
- API suite: 179 pass, 1 skipped.

Not covered:
- MSI (the Property table needs the compound file reader from #7).
- AppImage (needs a squashfs reader).
- Signatures are not checked. Windows programs whose resources sit beyond the first 8 MB of a file over 32 MB show only the format.
### 19 December 2026 · AUTHN-178 · Leftover decrypted media cleanup · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code, on branch `claude/media-temp-cleanup`. No builds, deployment or promotion.

- The ADP inventory (PR #9) found that HEIC, video and audio processing writes decrypted originals to `mkdtemp` directories that are removed only in `finally`, so a crash can leave plaintext in tmp. The repository does not define a private tmp mount for the service.
- New `temp-sweep.mjs` runs at account server startup and every hour. It removes `xid-media-`, `xid-heic-` and `xid-audio-metadata-` directories older than 15 minutes. It only touches real directories owned by the server's user and never follows links. The longest media job times out after 2 minutes.
- API suite: 162 pass, 1 skipped (HEVC), including a new sweep test (age, prefixes, links, plain files, other owners).

Not verified: the production tmp mount. A private or tmpfs mount for the service would still be the stronger fix.
### 19 December 2026 · AUTHN-338 · XLSX number formats · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code, on branch `claude/xlsx-number-formats`. No builds, deployment or promotion.

- XLSX previews ignored number formats, so dates showed as serial numbers (46375), percentages as fractions (0.255) and floating-point noise was visible (0.30000000000000004).
- New `number-format.mjs` applies each cell's format from `xl/styles.xml`. It covers dates and times, elapsed times, percentages, decimals, thousands separators, scientific notation, currency, literal text, and negative and zero sections. It honours `date1904`. Formats it cannot show faithfully (conditions, fractions) keep the plain value.
- API suite: 166 pass, 1 skipped (HEVC). New tests cover formatter edge cases, 3000 random format codes, and a LibreOffice-made fixture (`fixtures/number-formats.xlsx`) whose preview matches LibreOffice's own display.

Not verified: workbooks saved by Microsoft Excel. Legacy `.xls` (PR #7) and ODS number formats are not applied yet.

Review fixes (same branch):
- Fixed decimals round from 15 significant digits, half away from zero, so `1.005` with `0.00` shows `1.01` the way spreadsheets show it. Numbers of 1e21 and above show all their digits instead of exponent form.
- Exponent formats with more than one integer placeholder now behave like spreadsheets. With 12345, `##0.0E+0` shows `12.3E+3` (engineering style) and `00.00E+00` shows `12.35E+03`. When rounding carries into another digit, the exponent moves up.
- An empty section hides the value: `0;;` shows nothing for negatives and zero, and `;;;` hides everything. The XLSX preview keeps that empty text instead of falling back to the raw number.
- A trailing scaling comma after the decimal point (`0.0,`) divides by 1000.
- Text around `General` is kept, so `General" kg"` shows `5 kg`.
- Serial 60, the fictional 29 February 1900, keeps its raw value instead of showing the same date as serial 61.
- East Asian built-in IDs are handled. Those that are dates in every locale (27–31, 36, 50, 51, 54, 57, 58) show as ISO dates, and 32 and 33 show as times. 34, 35, 52, 53, 55 and 56 mean a date in some locales and a time in others, so they keep the raw value.
- API suite: 167 pass, 1 skipped.
### 19 December 2026 · AUTHN-336 · glTF models · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code, on branch `claude/gltf-models`. No builds, deployment or promotion.

- AUTHN-336 asked to evaluate glTF. Self-contained `.gltf` files (base64 buffers and images) now preview in 3D libraries. `gltf-library.mjs` repacks them into an in-memory GLB, so they use the same bounded GLB reader, textures, colours and animation. Files that point at separate `.bin` files are refused with a clear message and are never fetched. Separate textures are skipped.
- The dashboard's 3D library upload picker listed only `.stl,.obj,.ply`. It now also offers `.glb` and `.gltf`.
- API suite: 163 pass, 1 skipped (HEVC). New tests show a `.gltf` with two embedded buffers and a data-URI texture renders identical triangles, colours and animation to the same GLB, and cover external buffers, bad sizes, wrong versions, invalid JSON and non-image data URIs. Dashboard typecheck passed and 119 tests passed.

- Checked against the official Khronos glTF sample assets (not committed): the embedded Box, BoxTextured and Duck preview with textures (Duck: 4212 faces), and the separate-file BoxTextured gets the refusal message.

Not verified: other exporters' output (such as Blender), and the phone and desktop viewers with a `.gltf`.
### 19 December 2026 · AUTHN-335–339 · Share sheet reaches the newer libraries · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code, on branch `claude/share-sheet-library-kinds`. No builds, deployment or promotion.

- On iOS and Android, files shared into X-Center ID from another app were classified by a short extension list that predates the Apps, 3D model, Vector, Spreadsheet and Presentation libraries. A shared `.xlsx`, `.pptx`, `.stl`, `.apk` or `.svg` could only be saved into ordinary folders, not its matching library.
- `sharedFileKinds()` in `file-destinations.ts` mirrors the server's detection and lists every library a file can go into (for example `.csv` → Spreadsheets or Notes, `.svg` → Vector or Code, `.xlsx` → Spreadsheets or ZIP). The destination picker accepts a typed library when it matches any of them. Generic libraries keep their one-kind rule, secure and hidden folders stay excluded from incoming shares, and the server still checks the bytes on upload.
- Dashboard typecheck passed and 121 tests passed (2 new tests for the destination rules).

Not verified: the share sheet on iOS and Android devices.

### 19 December 2026 · Integration review of PRs #5–18

All 14 ready PRs merged into testing at `2fff235`. Resolved overlapping queue and viewer changes, corrected the locale import, aligned share destinations with supported formats and limited media cleanup to generated directory names.

[Source quality](https://github.com/Xarber/xcenter-id/actions/runs/50543618860) passed on the merged revision. Dashboard type checking and 145 tests passed. API passed 194 tests with the runtime HEVC decoder test skipped. Chrome checks covered offline spreadsheet previews, CSV edit replay, photo paging, bulk downloads and navigation after reconnect.

Next, reconcile any independent offline and vault work before promotion. Native share sheets, device previews and HEVC decoding still need runtime evidence. The ADP inventory does not establish production encryption coverage. Draft release PR #1 remains separate.

### 19 December 2026 · 1.11.0 production promotion

PR #1 merged at 6861a0c. After workflow startup failure, e24b069 granted the reusable desktop workflow read access to Actions metadata. [Release build 50545400351](https://github.com/Xarber/xcenter-id/actions/runs/50545400351) passed source quality and dashboard signing. Verified signed sequence 100002001, staged matching API and deployed e24b069 with e5f302b as rollback. Public revision, OpenID issuer and unauthenticated file rejection passed. The backup service now accepts the fixed stage directory alongside randomized staging names with the same ownership and write protection. Fresh verified backups passed before and after cutover.

Pending verification of all eight installer jobs, mobile signing, candidate collection and device tests. Publication and OTA activation remain separate.

### 19 December 2026 · Dashboard follow-up after 1.11.0

All entries below are **Queued** in request order for web, desktop and native. Verify narrow and wide layouts and native interactions before closing.

- **AUTHN-354 · Internet Accounts.** Right-align the CalDAV and CardDAV server copy buttons consistently with each other and the mail settings.
- **AUTHN-355 · Calendar.** Keep an actual calendar visible throughout the Calendar page. Build a full calendar mini-app around the hosted CalDAV data, including date navigation and creating, viewing, editing and deleting events. Verify changes in a connected client.
- **AUTHN-356 · Contacts.** Make Contacts a full mini-app for the single hosted address book with search, details, create, edit and delete. Verify CardDAV synchronization.
- **AUTHN-357 · Tracked items and alerts.** Redesign cross-app access as grouped permission controls with clear app identities and read/write scope. Move account notifications to a proper preferences section in main Settings. Always display known locations inline on an interactive map, with a small Open in Maps action. Remove the OpenStreetMap reveal button. Replace Update with Mark as here, requesting confirmation before using current location. Keep battery app/plugin-managed and mark stale readings in yellow. Show history as compact timestamped reading rows instead of duplicate item cards. Preserve sharing and item-specific alerts.
- **AUTHN-358 · Friend links.** Align and vertically center Link to X-Center contact beside the other friend actions. Add Link to friend to the contact editor in AUTHN-356. Reuse the same relationship from both directions and test linking, unlinking and duplicate prevention.

### 19 December 2026 · Viewer batch

- **AUTHN-359 · In Progress.** Add mouse orbit, wheel and pinch zoom and touch pan to models and vector previews, a package card with description above icon-led fields, rendered PowerPoint layouts with swipe carousel, uniform picker and floating navigation, icons for all library types and bounded fullscreen audio sizing. Check web, desktop and native with samples. Complete this active batch alongside AUTHN-354 through 358 per user request.

### 19 December 2026 · User-requested checkpoint · 48f35e6

AUTHN-354 through 359 are **Implemented**, pending verification. This supersedes the queued statuses above. Stopped at user request with reported usage at 10%, window and reset time unavailable. User reported a newly failed run. **Next action** identify its workflow, revision and failing step before retrying. No build, promotion or deployment requested at this checkpoint.

- 354–358. Aligned DAV and friend actions, month grid and event editing, contacts CRUD and friend linking, item maps, Mark as here, grouped permissions, reading history and notification settings. Chrome exercised item and friend flows and synthetic create forms. Hosted DAV tests covered writes, stale tags, ownership and field preservation. Still check a connected calendar/address book client, reverse friend links, narrow layouts and native interactions.
- 359. Shared gesture surfaces, package cards, slide layouts and carousel, kind icons and audio sizing. Chrome exercised sample GLB orbit, wheel and simulated pinch, SVG zoom, IPA and PPTX navigation including drag. Check native and desktop gestures, fullscreen music, complex decks and offline layouts. Legacy presentation fidelity remains limited.
- TypeScript clean, dashboard 145 passed, API 196 passed with HEVC decoder test skipped. Chrome offline worksheet check passed. UADS validator blocked by missing Python jsonschema. No device or production validation. Preserve unrelated work in the other checkout.

### 20 December 2026 · AUTHN-346 · Translation batch 6 · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code, on branch `claude/translate-developer-admin` (stacked on `claude/offline-sync-polish`). No builds, deployment or promotion.

- **Screens:** the web developer portal (`DeveloperPortal.web.tsx`), the developer documentation page (`DeveloperDocumentation.web.tsx`), web account administration (`AdminUsers.web.tsx`) and the phone developer portal (`DeveloperPortal.tsx`).
- 253 new keys in all six languages: 134 `dp*`, 67 `dd*` and 52 `au*`. The phone portal reuses 23 of the `dp*` keys from the web portal; the admin and documentation pages reuse 6 more. 7 existing keys are reused (`nfRefreshRequests`, `fiActionFailed`, `lvDescription`, `permissions`, `cancel`, `shDeleteAccount` and `caBackups`).
- Documentation paragraphs with inline links, `<code>` or `<strong>` are translated as whole sentences with `{name}` slots, filled by a small helper in the page. Code samples, API paths, HTTP methods, field and header names, scope identifiers and SDK names stay in English.
- The translation test covers 248 of the new keys. The other 5 legitimately match English: "Callback {number}" and "Web" in every language, "Website" and "Name: {name}" in German, and "Native" in French.
- Left in English on purpose: the code blocks, the "Stay signed in" and "Browseable" labels (the consent screen and storage settings they name are not translated), IMAP folder names, app status identifiers, storage unit names, and thrown error messages.
- Audit: 1414 → 1133 strings, 89 → 86 screens. The two portals and the admin page now report 0; the documentation page reports 6 (the items above).
- Dashboard typecheck passed. 143 tests pass, with both the default and the `de_DE` locale.

Not verified: native developer portal on devices (typechecked only); translations not reviewed by native speakers.

Phone file menu follow-up (same branch):
- **Long-press menu actions.** Select, Rename, Keep downloaded / Remove local download, Share, Move and Delete were left in English in batch 5, because the code compared their labels. Each action now has a stable `id` for the code, and its label is translated. Accessibility actions use the id as their name and the translated label as their label.
- **Photo viewer buttons.** "Delete photo" and "Favorite / Unfavorite" take their red colour and strike-through from flags, not from the English text, so they're translated too.
- **Row download button.** It used to render with an undefined icon. It now shows a cloud download icon, or a cloud check once the file is kept.
- No new keys were needed.
- Checks:
  - `tsc` is clean.
  - 143 tests pass, with both the default and the `de_DE` locale.
  - Chrome rendered `/docs` in English and Italian without errors, keeping all 7 inline code elements.

### 20 December 2026 · Failed run review · Contributor checkpoint

Answers the 48f35e6 next action. Read-only review; nothing was retried, built or deployed.

- **Workflow:** "X-Center ID production release", run 50545400351, on `main` at e24b069 (19 December, 22:03 UTC). The earlier startup failure (run 50545339131 on 6861a0c) is the one e24b069 fixed.
- **Failing job:** "native / ios (device)" (job 155962612740), step 12, "Build native preview and preserve entitlement requests". Steps 1–11 passed, including the OTA candidate export, prebuild and `pod install`. Step 12 started at 22:07:14 and never finished; steps 13–16 never ran.
- **Cause:** a runner failure, not a code or signing failure. The job's only error annotation is "The hosted runner lost communication with the server. Anything in your workflow that terminates the runner process, starves it for CPU/Memory, or blocks its network access can cause this error." The other annotation warns of macOS arm64 capacity constraints. Job logs were no longer available (404).
- **Knock-on:** `mobile-signing`, `sign-mobile` and `candidate` were skipped because they need the iOS device job. Every other job succeeded.
- **Next action (owner):** decide whether to re-run the failed jobs of 50545400351. If the iOS build loses the runner again, look at the build's memory use on the hosted macOS runner before assuming a code fault.

### 20 December 2026 · AUTHN-354 · Hosted DAV with real clients · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code on `claude/translate-developer-admin`. Answers PR #20's "Not covered: a connected CalDAV/CardDAV client … and a real address book". Loopback only, synthetic data; no production access.

- **Clients:** python-caldav 3.7 and vdirsyncer 0.21 (the sync engine behind khal and khard), pointed at hosted DAV. Rerun with `services/api/scripts/check-dav-clients/check.py` (31 checks).
- **Address book:** a synthetic one shaped like real exports, not anyone's contacts. 301 cards (about 2.9 MB) covering Apple grouped `item1.EMAIL` with `X-ABLabel`, a contact group, vCard 2.1, 3.0 and 4.0, 30 KB photos, year-less birthdays, escaped addresses and folded notes. Plus 150 events: all-day, TZID with VTIMEZONE, floating, weekly with a moved instance, yearly, alarms and attendees.

Bugs found and fixed:
1. **Filtered queries refused (403).** Any `calendar-query` or `addressbook-query` filter returned `supported-filter`. That covers date-range sync, which Apple Calendar, Thunderbird and DAVx⁵ use for their initial and windowed syncs, and lookup by UID. python-caldav couldn't edit an event it had just created. New `dav-query.mjs` evaluates RFC 4791 and RFC 6352 filters: comp, prop and param filters, `text-match` with the standard collations and match types, `is-not-defined`, and time ranges. Where an exact answer needs recurrence expansion or time zone data (recurring, floating, TZID or all-day events), it includes the event rather than risk dropping it. Unknown filter elements and collations still get `supported-filter`. `expand` is not applied; clients expand locally.
2. **Grouped emails hidden on the dashboard.** All 60 Apple-style contacts showed no email.
3. **Grouped emails duplicated by dashboard edits.** Editing one added a second `EMAIL` instead of replacing it. It's now replaced in place, and removing it also removes its label.
4. **Dashboard edits didn't fold lines.** A 30 KB photo became one 40,000-character line. Edits now fold at 75 octets, as the vCard and iCalendar RFCs ask.
5. **Contact groups treated as people.** Apple's and vCard 4's group cards were listed as contacts and offered for friend linking. Both now skip them.

Results:
- vdirsyncer: two-way sync in both directions, dashboard edits, creates and deletes reaching the client, and stale dashboard edits refused (412).
- API: 200 passed, 1 skipped (HEVC). Dashboard: 146 passed. UADS validator passed.

For the owner (not changed, as it's authentication):
- Every DAV request runs a synchronous `scryptSync` (33 ms here) for each of the owner's app passwords.
- A 451-item first sync therefore spends about 20 s blocking the API's event loop, which also stalls other users' requests.
- Suggested fix: a short-lived in-memory cache of verified (credential id, HMAC of password) pairs, still gated by `credentials.valid()` so revocation is immediate, or async `scrypt`.

Still not covered:
- **On devices:** iOS and Android keyboards, VoiceOver and TalkBack, and the system date pickers in `DirectoryPage.tsx` need a device or simulator.
- **Apple and Google clients:** Apple Calendar and Contacts, iOS account setup, and Google/DAVx⁵ weren't tested. Their discovery uses `.well-known`, which works. Pointing a client at the bare host does a `PROPFIND /`, which reaches the dashboard and gets 404.
- **No efficient sync:** there is no `getctag` or `sync-collection`, so clients list every ETag on each poll. Correct, but slower for big books.
- **Recurring events in the month grid:** the dashboard shows them only on their first date.
### 20 December 2026 · Failed run after 1.11.0 · Diagnosis only

Answers the 48f35e6 **Next action**. The failed run is [X-Center ID production release 50545400351](https://github.com/Xarber/xcenter-id/actions/runs/50545400351), started by the push of e24b069 to main on 19 December. Every job passed except **native / ios (device)**. That job failed at step 12, *Build native preview and preserve entitlement requests*, after about 48 minutes. Its annotation reports that the hosted runner lost communication with the server, along with a macOS arm64 capacity notice. This is a GitHub runner failure, not a source error. The sign-mobile, candidate and mobile-signing jobs were skipped as a result. The earlier run at 6861a0c was the workflow startup failure that e24b069 fixed. **Next action:** the owner re-runs only the failed jobs of 50545400351. Nothing was retried or changed here.

### 20 December 2026 · AUTHN-354–358 · Calendar, Contacts and friend links verified · Contributor checkpoint

Exercised the 48f35e6 batch in Chrome with synthetic data, at desktop width and at 375 px, in English and German.

- **354 · Verified in Chrome.** CalDAV and CardDAV copy buttons share one right edge at both widths, with no overflow. Nit: each row's label sits slightly above its URL.
- **355 / 356 · Verified in Chrome.** Month grid, day selection, event dots, editing (only changed fields are sent, with the current tag), all-day guidance, delete confirmation, empty-title refusal and new events at 09:00 local. Fixed: every string in the mini-apps was hard-coded English (33 `dir*` keys added in six languages, with a test), errors and confirmations used the same unstyled text, and the selected day was not exposed to screen readers on web (`aria-pressed` added).
- **358 · Fixed, then verified.** Duplicate prevention was missing. The contact editor linked one contact to several friends, never showed the existing link, offered no unlink, and its "Friend linked." confirmation appeared as an error. Now the API refuses a contact already linked to another friend in the same address book (409, naming the friendship), with store and route tests. The editor shows *Linked to friend @name* with **Unlink**, marks friends linked elsewhere, refuses to move a friend's link silently, and names the friend when the server refuses. Linking from Friends and from Contacts uses the same relationship. Native request errors now keep the response body for this.
- **357.** check-items-contacts passed unchanged.
- New `apps/dashboard/scripts/check-directory-apps.mjs`: 20 steps, run at 1280 px in English and at 375 px in German.
- Dashboard TypeScript clean, 146 tests passed. API 197 passed, 2 skipped (needs local ports). UADS validator passed (16 declarations). Chrome checks passed: directory apps, items/contacts, release summary, reconnect, offline viewers.
- Still open: a connected CalDAV/CardDAV client, native Calendar and Contacts interactions, and a real address book with linked friends. No build or deployment.

### 21 December 2026 · AUTHN-360 · In Progress

Resolve the four reported dependency alerts before further queue work. Both lockfiles still select affected semver releases and the desktop builder also selects two affected minimatch versions. Verify clean installs, dependency resolution, existing tests and the release packager imports. Keep testing separate from release promotion.

**AUTHN-360 · Verified on testing lockfiles.** Reanimated resolves semver 7.8.6. Desktop overrides target only the affected semver and minimatch ranges and select 7.8.6 and 11.0.10. Alerts 64, 65 and 67 were open on main. Alert 68 was auto-dismissed but its affected desktop dependency remained and is also patched here. No alerts were manually dismissed. All three npm audits returned zero findings. Node 24 clean installs without scripts, dependency resolution, dashboard typecheck, 149 dashboard tests and 421 desktop tests passed, including packaging matcher compatibility. Recheck Dependabot after the normal default-branch promotion.
