# X-Center ID desktop

The desktop app for macOS, Windows and Linux is an Electron client for the production account dashboard. It shares account management, devices, apps, files, and mail with the hosted dashboard. Its Go menu opens each of those destinations and Settings.

Choose **Sign in with a passkey** in the desktop app. X-Center ID opens your default browser to use or create a passkey. Approve sign-in there and return to the desktop app, which finishes automatically. **Open browser** retries opening the approval page. **Sign in on another device** still offers a QR code.

The desktop app and browser keep separate sessions. A short-lived approval link and a separate HttpOnly cookie bind the handoff to the desktop window that initiated it. The browser shows the account being approved and the app can finish the request once. The handoff leaves browser credentials in the system browser and works with the existing version 1.0.0 desktop downloads.

## Desktop previews

Run the [desktop preview workflow](https://github.com/Xarber/xcenter-id/actions/workflows/desktop-preview.yml) manually on `testing` to create Apple Silicon and Intel macOS DMGs, an x64 Windows installer, and x64 Linux AppImage and Debian packages. It uses the protected dashboard signer and embeds the same pinned update verification key as stable installers. The Mac OS packages use ad hoc signing and are not notarized. Each build artifact includes SHA-256 checksums and the exact source commit. A preview installer is not a public OTA release. Publishing a compatible signed dashboard is a separate operation. Reinstall once if an older disposable desktop preview has updates disabled.

For local development, run `npm ci`, `npm test`, and `npm start` from `apps/desktop`. The app uses a private, persistent browser profile with a sandboxed renderer, no Node bridge, and a top-level navigation restriction to the production issuer. Pop-up links open in the system browser.

## Mount account files on macOS (desktop preview 1.3.0)

All signed-in desktop accounts automatically mount at launch or when added. Each account has its own username-named, writable NetFS/WebDAV volume under /Volumes; switching the active dashboard account does not switch any mounted volume's identity. Ejecting a volume suppresses automatic reconnection until the next app launch. Signing out or losing authorization revokes only that mount and discards its protected-folder cache.

Desktop 1.3.3 removes the manual mount shortcut from the WebDAV fallback. Open the automatically mounted account under Finder **Locations**. Desktop 1.3.2 retired the generated Favorites folder and its **Account files** alias. The migration removes only alias files whose inode and contents match the app-owned manifest. A sidebar pin is a separate Finder preference and can be removed from its context menu. The fallback uses WebDAV and app folders have Finder's generic icon. Apple File Provider registration is tracked in the [native Finder implementation](FILE_PROVIDER.md).

The desktop app reads its own saved-session cookies, validates each issuer account, and obtains an independent mount token and random WebDAV password for each account. The mount only listens on loopback.

### Background and startup

Open **Desktop Settings** from the app menu with **⌘,**, or from the Go menu, the menu-bar icon, or the dashboard’s Settings page. The native panel shows the installed desktop version. The hosted dashboard displays its own release version independently.

With **Keep running in the background** on, closing the dashboard or pressing **⌘Q** hides the desktop windows and keeps account volumes connected. Use **Quit X-Center ID Completely** from the app menu or menu-bar icon to stop the app and disconnect volumes. Turning the background preference off restores standard quit behavior. **Open at login** uses the macOS login-item API and is off unless enabled by the user.

### Secure and hidden folders

Opening a PIN-protected folder in Finder prompts in an X-Center ID desktop window. A passkey-protected folder opens the website in the default browser. Use the same account. Confirm with the folder's own credential. A new mount has no web-dashboard folder grants. Moving or deleting a secure folder requires fresh approval for that exact operation. Move or delete separately protected descendants individually. When the request takes longer than Finder's wait, complete the confirmation and retry the operation.

To reveal a hidden folder, enter its passphrase as a new folder name in its parent. The server checks the hidden index, reveals the existing folder for this mount, and refuses to create the passphrase as a stored folder name. If Finder first creates an empty unnamed folder and then renames it, the temporary folder is removed when the reveal succeeds. Refresh the directory and open the revealed folder by its real name. Finder may show a name-conflict message because the requested new folder was deliberately not created.

**Go → Lock Finder folders** disconnects and remounts the volume to discard Finder's cache. Explicit Quit, signing out of that account or the first secure approval’s 15-minute expiration disconnects its volume. Protected-folder expiry remounts that account with a fresh scope. Switching the active account retains the other independent volumes. Finder makes background metadata and directory requests, so the app cannot reliably detect when a person navigates away from a folder. Until remount, the operating system can cache data from an unlocked folder. Local programs running as the signed-in macOS user can open files on an authorized mounted volume. Third-party X-Center ID app tokens remain unable to access secure folders. Shared files are outside this mount.

The WebDAV adapter implements the subset exercised by macOS (directory listing, ranges, exclusive depth-zero locks, create, upload, move and delete), with optimistic server-side revision checks and atomic file replacement. It does not implement server-side WebDAV COPY or arbitrary WebDAV property editing. Copy using the ordinary filesystem read/write path. A remote account or media failure returns an error instead of an empty directory. See the [WebDAV standard](https://www.rfc-editor.org/rfc/rfc4918.html).

## App containers and collections

Visible app containers appear next to personal folders at the volume root, using the current name from the app registry. Browseable binary files can be read; Browseable and Editable files can be replaced, renamed within the same container, or deleted. The developer may also read private binary files in their own linked account if the existing verified app record-browsing setting allows it. Containers themselves cannot be renamed, moved, or deleted; Finder cannot upload new app binary files or move files across namespaces.

When the signed-in account owns a verified linked app and its record visibility toggle is on, its collection folders contain JSON records. A Finder record listing requests the existing account-only container API with `?finder=1` for exact canonical JSON content bytes and revision. The adapter creates or updates JSON using the same optimistic revision and quota checks as the web editor; it preserves the record's public and reader flags. Delete a record explicitly to remove it. Collection creation starts with an ephemeral empty folder until the first record is successfully written; empty collections have no persistent server object. The mount supports a bounded in-memory empty-file placeholder and temporary file replacement for compatible editor save operations; neither creates invalid JSON on the server. JSON IDs and collection names use existing API rules. Committed record IDs cannot be renamed or moved; recursive deletion of nonempty collections and cross-app namespace moves are intentionally refused. No general account, third-party app, service database, or other developer gains access to private records. Revoking visibility or unlinking the app denies subsequent record operations at the server.

Each mount's named PIN approval opens a temporary isolated desktop browser session tied to that account. Passkey approvals use the normal browser with a matching account chooser; the server still verifies the owner and approval ticket. The mounted files can be accessed by the signed-in local macOS user, including local programs.

## Verification

Run `npm test` in `apps/desktop` and `npm test` in `services/api`. On a Mac with the existing command-line tools, run `npm --prefix apps/desktop run prepare:mac` and `node apps/desktop/macos/finder-smoke.mjs` from the repository root. The smoke test mounts an isolated in-memory account, performs real macOS filesystem writes and a secure-folder unlock, rename, deletion and hidden reveal, and ejects its synthetic volume. A separate Chrome virtual authenticator verified passkey approval in a different browser session. The corrected 1.1.0 Apple Silicon package mounted and listed the live account successfully. Physical folder credentials and the installed mobile drawer remain unverified.

Run `node apps/desktop/macos/app-containers-smoke.mjs` after compiling both macOS helpers and installing the existing API dependencies. AppKit resolves actual folder icons on the disposable volume. Check the app file and distinct icons for the app, the generic library and every library kind. The two-account smoke test below should run without other X-Center ID volumes connected.

Run `node apps/desktop/macos/multi-account-smoke.mjs` after compiling both native helpers. It uses two independent synthetic accounts, mounts them with their names, checks account and app isolation, real JSON creation/edit/delete and native custom icon flags, tests switch and sign-out, and ejects only its fixture volumes.

### Finder enumeration reliability (desktop 1.3.1)

Live 1.3.0 enumeration reproduced EINVAL errors and intermittent empty folders. Finder duplicates parent lookups and the issuer has an 8 requests/second per-IP limit with a burst of 50. Request pressure is a credible contributor, not yet confirmed by live status logs (access logging is disabled). Version 1.3.1 coalesces concurrent listings, retains successful metadata for at most 1.2 seconds, invalidates on mutations, verifies local saved-session membership even before a cached request, and retries only safe read/ping requests on 429. Failures are not cached or turned into empty account listings. The server rate limits are unchanged. The Apple Silicon package from preview run 47629750498 was installed on the Mac after verifying its checksum and source revision 84d283b. Five consecutive live read-only scans returned three app folders, 15 collections, and 22 record entries each time with zero errors. Follow-up [native File Provider migration](FILE_PROVIDER.md) supersedes the shortcut layout once registration is validated.

### Window and trackpad shortcuts

Use **⌘W** to close the focused window and **⌘M** to minimize it. **⌘[** and **⌘]** move through dashboard history. The trackpad can pinch to zoom and swipe through dashboard history when macOS sends the horizontal page swipe. The installed package and the hosted web dashboard use the same marketing version starting with 1.3.5.


## Finder integration and direct folder metadata (next preview)

Desktop Settings now has a persistent **Finder integration** switch. Turning it off gracefully ejects all account volumes before revoking their grants, stops automatic reconciliation and cookie-triggered mounts, and preserves the dashboard. If macOS refuses to eject an in-use volume, the preference remains enabled and asks the user to close files. Turning it on reconciles all currently saved accounts. Signed File Provider domains use their separate domain lifecycle when available.

Real mounted app-container folders now use a local, read-only AppleDouble projection of the registered icon rather than an alias or Favorites shortcut. The macOS helper generates FinderInfo and resource-fork metadata on a private disposable directory with AppKit/copyfile; the local authenticated WebDAV server serves the metadata sidecars only for currently visible real folders. Secure and revealed hidden folders request lock and eye-off system symbols, respectively. Metadata is not stored as cloud content, does not consume account quota, cannot be edited via the mount, and never overrides a real account file with a colliding sidecar name. Generated icons use a bounded per-mount memory cache. The helper cannot expose names of undisclosed hidden folders. Ordinary account files continue to stream remotely.

On the development Mac, an isolated two-account mount using the actual updated helper and DAV server produced AppKit-rendered icon PNG hashes identical to the local branded-folder fixture on both mounted folders, while independent account reads, developer record edits, sign-out, and disable/re-enable passed. The installed desktop package and user account are unchanged pending the next validated preview. A subsequent isolated mount verified rendered lock and eye-off icons against separate local fixtures and confirmed the hidden entry was not visible to the other account. Installed real-account verification still remains.

### Branded volume names and locked folder projection

New account mounts use `X-Center-ID-<username>` as their Finder volume name; the actual host remains a private loopback address and the URLs retain the X-Center ID path. No DNS or host configuration is changed. Locked secure directories stay visible as empty until authorized, and their empty listing is never cached by the bridge. Hidden folders are omitted until revealed; successful reveal acknowledges the creation request and invalidates the listing. Synthetic icon sidecar deletions are harmless without modifying genuine data. The protected icon is a native folder with a contrasting lock or eye-off badge. An isolated two-account macOS mount verified rendered icons and branded volumes, and a separate fixture verified locked-folder deletion approval and successful hidden reveal. The themed DMG artwork is editable SVG with a raster export; packaged layout needs inspection.

### Finder deletion and system-browser confirmation (1.6.0)

Finder deletes virtual icon sidecars before the actual directory. Re-listing those sidecars immediately made the directory appear in use. The mount now temporarily suppresses removed synthetic entries, without touching account data or allowing reserved names to become real files. A real Finder Trash/Delete request on an isolated nonempty locked folder reached the folder-specific confirmation and removed the folder only after approval. Mount open approvals are cancelled when superseded by rename/delete to avoid duplicate prompts. Cancelled or expired approvals leave data intact. Larger inset glyphs identify secure and hidden folders.

Electron sends management WebAuthn operations to the system browser. The initiator creates a short-lived, account/session-bound confirmation and polls a one-use receipt. Secure folder enrollment/unlock uses scope-bound proof of the initiating account when the browser has no matching session; only the specific folder approval is authorized, never a general browser session or account switch. Wrong-account passkeys cannot approve. The DMG uses the sign-in night gradients exported at 1x and 2x from its editable SVG. Actual packaged DMG and real passkey testing remain required.

In 1.7.0 the Add passkey control uses an account-bound system-browser enrollment flow. The requesting Electron session creates a short-lived receipt, requires authentication with an existing passkey for that exact account, then creates a new passkey in the browser. Enrollment is scoped to the requesting session, not whichever browser account is active; status consumes the successful receipt once. The native/desktop sign-in page has a consent-style account card with the avatar, name, username, trust badges and account chooser.

1.7.1 updates the server-rendered `/account-approval/:ticket` desktop approval page, not merely the native-session page, with the consent-style account card and existing account selection flow.

### Custom volume icon, unprefixed volume names, and Finder Locations (1.9.3)

Each mounted account WebDAV volume now projects read-only virtual `._.` (AppleDouble `com.apple.FinderInfo` custom-icon flag) and `.VolumeIcon.icns` (generated by `icon.m` with ImageIO from the rounded liquid-glass `.app` bundle icon via `NSWorkspace.sharedWorkspace iconForFile:` in packaged builds, falling back to `apps/desktop/macos/volume-icon.png`, and mirrored into `apps/desktop/macos/volume-icon.icns` for the macOS DMG installer volume icon) at the volume root without writing metadata files to cloud storage or shadowing real account files with matching names. On macOS, `NSWorkspace.shared.icon(forFile:)` on real isolated mounts matches the rounded liquid-glass X-Center ID icon hash. Because the custom volume icon identifies the drive visually, mounted account volumes drop the `X-Center-ID-` prefix and use `<username>` directly (retaining a fallback prefix only if a leading dot would hide the mount in Finder).

Finder does not expose a supported macOS API for an application to pin a server-mounted WebDAV volume directly as a top-level item in Finder's **Locations** sidebar section without adding a Favorites alias:

- `mount.m` mounts via `NetFSMountURLSync` without `MNT_DONTBROWSE` (`volumeIsBrowsable = true`), so macOS surfaces mounted WebDAV shares under **Locations** / **Connected servers** only according to the user's Finder Sidebar preferences.
- `CoreServices` `LSSharedFileList` (`kLSSharedFileListFavoriteVolumes`) is deprecated (`API_DEPRECATED("No longer supported", macos(10.5, 10.11))`), `~/Library/Application Support/com.apple.sharedfilelist/` is TCC-protected (`Operation not permitted`), and Finder's scripting dictionary exposes no sidebar or Locations API.
- Direct top-level cloud locations in Finder remain the exclusive capability of a team-signed Apple File Provider extension (`NSFileProviderManager.add(_:)`, already implemented in `apps/desktop/macos/file-provider/` and `file-provider-host.mjs` and gated on signing).

### Disconnected startup after an update

Electron's [connectivity hint](https://www.electronjs.org/docs/latest/api/net#netisonline) does not establish that the issuer is reachable. Startup limits the compatibility probe to five seconds. A device known to be disconnected or an unavailable probe can open an isolated dashboard using the signed embedded release or a newer confirmed, compatible copy. Recheck signatures and all asset digests on disk. A staged or interrupted trial cannot activate here. An explicit protocol mismatch still follows hosted recovery.

Offline documents have their own HTTPS handler and no connection permission. A reconnect click bypasses client routing so the trusted process can check reachability before replacing the window. A failed check leaves the offline view in place. The normal startup path verifies compatibility again before enabling a connected document. Only safe dashboard paths can resume. Do not equate browser proxy tests with an offline main process.

### Concurrent uploads to an empty library

Several macOS writes may have reserved their destinations before the first file determines the library type. For a Finder account upload, or a supported first-party app-folder upload, a successful type change returns `folderKind` plus a private `libraryAdoption` receipt containing the exact folder revisions before and after the change. Folder revision includes the encrypted folder envelope, parent and, for app folders, visibility. Clients with older servers retain the conservative conflict behavior.

The WebDAV handler updates the expected revision only for sibling creates already pending on that mount, only if the before value matches their original folder and only for this known transition. Commit still requires the live folder ID, revision, kind, secure scope, file revision, authorization and lock. The server independently checks grants, quota and bytes. A concurrent rename, manual conversion, unrelated update or mixed format remains an error. Third-party APIs do not receive the receipt.

The loopback `finder-smoke.mjs` check imports a renamed archive with a favorite, creates a Music library, writes three concurrent MP3s with no ID3 tags and checks every digest through the real volume and the API. It polls for the approved listing after verifying a locked directory starts empty. PIN approval uses a fixture. No desktop user state is involved.

### Finder upload completion

The local WebDAV bridge reserves at most four receiving paths. It now acknowledges each PUT after releasing its temporary upload file, disk reservation and receiver slot. A slow disk close stays outside the serialized mutation queue, so unrelated reads and writes can continue. Finder can start an AppleDouble metadata write as soon as the preceding file succeeds. The metadata remains local. Run `node --test finder-concurrency.test.mjs finder-upload.test.mjs` in `apps/desktop` to exercise delayed closes, lock changes, revoked access, interrupted transfers and library uploads.
