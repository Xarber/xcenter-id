# X-Center ID desktop

The desktop app for macOS, Windows and Linux is an Electron client for the production account dashboard. It shares account management, devices, apps, files, and mail with the hosted dashboard. Its Go menu opens each of those destinations and Settings.

Choose **Sign in with a passkey** in the desktop app. X-Center ID opens your default browser to use or create a passkey. Approve sign-in there and return to the desktop app, which finishes automatically. **Open browser** retries opening the approval page. **Sign in on another device** still offers a QR code.

The desktop app and browser keep separate sessions. A short-lived approval link and a separate HttpOnly cookie bind the handoff to the desktop window that initiated it. The browser shows the account being approved and the app can finish the request once. The handoff leaves browser credentials in the system browser and works with the existing version 1.0.0 desktop downloads.

## Desktop previews

The [desktop preview workflow](https://github.com/Xarber/xcenter-id/actions/workflows/desktop-preview.yml) in the X-Center ID repository creates Apple Silicon and Intel macOS DMGs, an x64 Windows installer, and x64 Linux AppImage and Debian packages. The Mac previews use ad hoc signing and are not notarized. Each build artifact includes SHA-256 checksums and the exact source commit.

For local development, run `npm ci`, `npm test`, and `npm start` from `apps/desktop`. The app uses a private, persistent browser profile with a sandboxed renderer, no Node bridge, and a top-level navigation restriction to the production issuer. Pop-up links open in the system browser.

## Mount account files on macOS (desktop preview 1.3.0)

All signed-in desktop accounts automatically mount at launch or when added. Each account has its own username-named, writable NetFS/WebDAV volume under /Volumes; switching the active dashboard account does not switch any mounted volume's identity. Ejecting a volume suppresses its automatic reconnection until **Go → Files in Finder**, or the next app launch. Signing out or losing authorization revokes only that mount and discards its protected-folder cache.

Choose **Go → Files in Finder** (also in the menu bar) to open the local branded **X-Center ID** location. Add the location to Finder Favorites for a persistent sidebar shortcut. Its account folders show the profile photo, or a system person icon if no picture is available. Within each is an **Account files** alias to the real mounted volume and native branded aliases to that account's visible app containers. The shortcut group is read-only and generated locally; copy new data into the actual mounted account volume, not the local shortcut directory. All account and app aliases refer to the real folders, not copies. It is not a registered macOS File Provider domain: the current ad hoc distribution cannot be assumed to have signed, provisioned File Provider/FSKit extension capabilities, and Apple WebDAV does not expose the custom-folder FinderInfo resource-fork behavior needed for branded icons inside the mount. Therefore the real WebDAV volumes retain system icons and their app folders retain generic folder icons. The local account group supplies branded aliases directly under each account location without pretending to be CloudStorage or altering system configuration.

The local group uses an app-owned stable path in Application Support. Its manifest records generated alias file identities and cleanup removes only matching generated aliases; unrecognized local files are preserved. It never stores server tokens or downloaded file bodies. The app uses per-saved-session cookies from its own Electron profile, validates its current cookie set and the issuer's account identity, and grants an independent mount token and random WebDAV password for each account. Nothing is shared with other apps or advertised to the LAN.

### Background and startup

Desktop settings are accessible in Settings, the Go menu, or the X-Center ID menu-bar icon. **Keep running in the background** is on by default; closing the main window hides it and retains the mounted volumes. Turning it off makes window closure quit the app and disconnect the volumes. Explicit Quit always revokes all mounts. **Open at login** uses the macOS login-item API and reflects its actual authorization status; it is not enabled automatically. The menu-bar icon shows account-volume status. No new login item or system extension is required for normal auto-mounting.

### Secure and hidden folders

Opening a PIN-protected folder in Finder prompts in an X-Center ID desktop window. A passkey-protected folder opens the website in the default browser. Use the same account. Confirm with the folder's own credential. A new mount has no web-dashboard folder grants. Moving or deleting a secure folder requires fresh approval for that exact operation. Move or delete separately protected descendants individually. When the request takes longer than Finder's wait, complete the confirmation and retry the operation.

To reveal a hidden folder, enter its passphrase as a new folder name in its parent. The server checks the hidden index, reveals the existing folder for this mount, and refuses to create the passphrase as a stored folder name. If Finder first creates an empty unnamed folder and then renames it, the temporary folder is removed when the reveal succeeds. Refresh the directory and open the revealed folder by its real name. Finder may show a name-conflict message because the requested new folder was deliberately not created.

**Go → Lock Finder folders** disconnects and remounts the volume to discard Finder's cache. Explicit Quit, signing out of that account or the first secure approval’s 15-minute expiration disconnects its volume. Protected-folder expiry remounts that account with a fresh scope. Switching the active account retains the other independent volumes. Finder makes background metadata and directory requests, so the app cannot reliably detect when a person navigates away from a folder. Until remount, the operating system can cache data from an unlocked folder. Local programs running as the signed-in macOS user can open files on an authorized mounted volume. Third-party X-Center ID app tokens remain unable to access secure folders. Shared files are outside this mount.

The WebDAV adapter implements the subset exercised by macOS (directory listing, ranges, exclusive depth-zero locks, create, upload, move and delete), with optimistic server-side revision checks and atomic file replacement. It does not implement server-side WebDAV COPY or arbitrary WebDAV property editing. Copy using the ordinary filesystem read/write path. A remote account or media failure returns an error instead of an empty directory. See the [WebDAV standard](https://www.rfc-editor.org/rfc/rfc4918.html).

## App containers and collections

Visible app containers appear next to personal folders at the volume root, using the current name from the app registry. Browseable binary files can be read; Browseable and Editable files can be replaced, renamed within the same container, or deleted. The developer may also read private binary files in their own linked account if the existing verified app record-browsing setting allows it. Containers themselves cannot be renamed, moved, or deleted; Finder cannot upload new app binary files or move files across namespaces.

When the signed-in account owns a verified linked app and its record visibility toggle is on, its collection folders contain JSON records. A Finder record listing requests the existing account-only container API with `?finder=1` for exact formatted content bytes and revision. The adapter creates or updates JSON using the same optimistic revision and quota checks as the web editor; it preserves the record's public and reader flags. Delete a record explicitly to remove it. Collection creation starts with an ephemeral empty folder until the first record is successfully written; empty collections have no persistent server object. The mount supports a bounded in-memory empty-file placeholder and temporary file replacement for compatible editor save operations; neither creates invalid JSON on the server. JSON IDs and collection names use existing API rules. Committed record IDs cannot be renamed or moved; recursive deletion of nonempty collections and cross-app namespace moves are intentionally refused. No general account, third-party app, service database, or other developer gains access to private records. Revoking visibility or unlinking the app denies subsequent record operations at the server.

Each mount's named PIN approval opens a temporary isolated desktop browser session tied to that account. Passkey approvals use the normal browser with a matching account chooser; the server still verifies the owner and approval ticket. The mounted files can be accessed by the signed-in local macOS user, including local programs.

## Verification

Run `npm test` in `apps/desktop` and `npm test` in `services/api`. On a Mac with the existing command-line tools, run `npm --prefix apps/desktop run prepare:mac` and `node apps/desktop/macos/finder-smoke.mjs` from the repository root. The smoke test mounts an isolated in-memory account, performs real macOS filesystem writes and a secure-folder unlock, rename, deletion and hidden reveal, and ejects its synthetic volume. A separate Chrome virtual authenticator verified passkey approval in a different browser session. The corrected 1.1.0 Apple Silicon package mounted and listed the live account successfully. Physical folder credentials and the installed mobile drawer remain unverified.

Run `node apps/desktop/macos/app-containers-smoke.mjs` after compiling both macOS helpers to verify native mounted app file access and the actual alias custom-icon flag.

Run `node apps/desktop/macos/multi-account-smoke.mjs` after compiling both native helpers. It uses two independent synthetic accounts, mounts them with their names, checks account and app isolation, real JSON creation/edit/delete and native custom icon flags, tests switch and sign-out, and ejects only its fixture volumes.
