# X-Center ID desktop

The desktop app for macOS, Windows and Linux is an Electron client for the production account dashboard. It shares account management, devices, apps, files, and mail with the hosted dashboard. Its Go menu opens each of those destinations and Settings.

Choose **Sign in with a passkey** in the desktop app. X-Center ID opens your default browser to use or create a passkey. Approve sign-in there and return to the desktop app, which finishes automatically. **Open browser** retries opening the approval page. **Sign in on another device** still offers a QR code.

The desktop app and browser keep separate sessions. A short-lived approval link and a separate HttpOnly cookie bind the handoff to the desktop window that initiated it. The browser shows the account being approved and the app can finish the request once. The handoff leaves browser credentials in the system browser and works with the existing version 1.0.0 desktop downloads.

## Desktop previews

The [desktop preview workflow](https://github.com/Xarber/xcenter-id/actions/workflows/desktop-preview.yml) in the X-Center ID repository creates Apple Silicon and Intel macOS DMGs, an x64 Windows installer, and x64 Linux AppImage and Debian packages. The Mac previews use ad hoc signing and are not notarized. Each build artifact includes SHA-256 checksums and the exact source commit.

For local development, run `npm ci`, `npm test`, and `npm start` from `apps/desktop`. The app uses a private, persistent browser profile with a sandboxed renderer, no Node bridge, and a top-level navigation restriction to the production issuer. Pop-up links open in the system browser.

## Mount account files on macOS

Sign into X-Center ID and choose **Go → Mount Files in Finder**. The volume opens in Finder as **X-Center-ID**. The native network location may appear as **127.0.0.1** in Finder’s sidebar. The app must remain running. Open, copy, create, rename, move and delete your personal files and folders. Ordinary writes and replacements use the account quota and encrypted chunk transfers. A replacement keeps the original file ID, updates its hash, and rejects a stale revision. A temporary replacement upload requires spare quota while the old content remains available.

The native NetFS helper mounts a loopback-only authenticated WebDAV volume without AppleScript authentication dialogs. Mount credentials are ephemeral and supplied over standard input. The app checks the active session on each request. The Finder window is opened by a separate OS process so the mount server can answer filesystem queries while LaunchServices opens the volume. Eject the volume or select **Go → Disconnect Finder** before quitting. Choose Mount again if it was ejected. A new mount checks for abandoned X-Center-ID volumes. macOS can store metadata sidecars alongside normal files.

### Secure and hidden folders

Opening a PIN-protected folder in Finder prompts in an X-Center ID desktop window. A passkey-protected folder opens the website in the default browser. Use the same account. Confirm with the folder's own credential. A new mount has no web-dashboard folder grants. Moving or deleting a secure folder requires fresh approval for that exact operation. Move or delete separately protected descendants individually. When the request takes longer than Finder's wait, complete the confirmation and retry the operation.

To reveal a hidden folder, enter its passphrase as a new folder name in its parent. The server checks the hidden index, reveals the existing folder for this mount, and refuses to create the passphrase as a stored folder name. If Finder first creates an empty unnamed folder and then renames it, the temporary folder is removed when the reveal succeeds. Refresh the directory and open the revealed folder by its real name. Finder may show a name-conflict message because the requested new folder was deliberately not created.

**Go → Lock Finder folders** disconnects and remounts the volume to discard Finder's cache. Closing the app, signing out, changing accounts or the first secure approval's 15-minute expiration disconnects the volume. Finder makes background metadata and directory requests, so the app cannot reliably detect when a person navigates away from a folder. Until remount, the operating system can cache data from an unlocked folder. Local programs running as the signed-in macOS user can open files on an authorized mounted volume. Third-party X-Center ID app tokens remain unable to access secure folders. Shared files are outside this mount.

The WebDAV adapter implements the subset exercised by macOS (directory listing, ranges, exclusive depth-zero locks, create, upload, move and delete), with optimistic server-side revision checks and atomic file replacement. It does not implement server-side WebDAV COPY or arbitrary WebDAV property editing. Copy using the ordinary filesystem read/write path. A remote account or media failure returns an error instead of an empty directory. See the [WebDAV standard](https://www.rfc-editor.org/rfc/rfc4918.html).

## App containers (desktop preview 1.2.0)

Visible app containers appear next to personal folders at the volume root, using the current name from the linked account's app registry. Only Browseable binary files are exposed in these folders; Editable files can be replaced, renamed within the same container, or deleted. Containers themselves cannot be renamed, moved, or deleted, and Finder cannot add new app files or move files between namespaces. App records, private files and service storage stay outside Finder. The dashboard continues to provide its existing developer-only records view. Existing account endpoints enforce ownership, linkage and file visibility; the local mount requires its active account session and mount grant.

Choose **Go → App containers in Finder** for native Finder aliases with each app's current icon. The temporary local shortcut directory is regenerated on request and removed when disconnecting. These aliases point to the real mounted folders, not copies of their files. Apps without an uploaded icon use the normal system folder alias icon. Apple's WebDAV filesystem did not expose the custom FinderInfo/resource fork from synthesized AppleDouble files in the mount test, and the mounted folders rendered with identical system icons through NSWorkspace. The branded shortcut view therefore uses native local aliases rather than storing artificial icon files in the account. Direct custom icons on the mounted folders remain a platform limitation.

## Verification

Run `npm test` in `apps/desktop` and `npm test` in `services/api`. On a Mac with the existing command-line tools, run `npm --prefix apps/desktop run prepare:mac` and `node apps/desktop/macos/finder-smoke.mjs` from the repository root. The smoke test mounts an isolated in-memory account, performs real macOS filesystem writes and a secure-folder unlock, rename, deletion and hidden reveal, and ejects its synthetic volume. A separate Chrome virtual authenticator verified passkey approval in a different browser session. The corrected 1.1.0 Apple Silicon package mounted and listed the live account successfully. Physical folder credentials and the installed mobile drawer remain unverified.

Run `node apps/desktop/macos/app-containers-smoke.mjs` after compiling both macOS helpers to verify native mounted app file access and the actual alias custom-icon flag.
