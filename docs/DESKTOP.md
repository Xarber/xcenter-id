# X-Center ID desktop

The desktop app for macOS, Windows and Linux is an Electron client for the production account dashboard. It shares account management, devices, apps, files, and mail with the hosted dashboard. Its Go menu opens each of those destinations and Settings.

Choose **Sign in with a passkey** in the desktop app. X-Center ID opens your default browser to use or create a passkey. Approve sign-in there and return to the desktop app, which finishes automatically. **Open browser** retries opening the approval page. **Sign in on another device** still offers a QR code.

The desktop app and browser keep separate sessions. A short-lived approval link and a separate HttpOnly cookie bind the handoff to the desktop window that initiated it. The browser shows the account being approved and the app can finish the request once. The handoff leaves browser credentials in the system browser and works with the existing version 1.0.0 desktop downloads.

## Desktop previews

The [desktop preview workflow](https://github.com/Xarber/xcenter-id/actions/workflows/desktop-preview.yml) in the X-Center ID repository creates Apple Silicon and Intel macOS DMGs, an x64 Windows installer, and x64 Linux AppImage and Debian packages. The Mac previews use ad hoc signing and are not notarized. Each build artifact includes SHA-256 checksums and the exact source commit.

For local development, run `npm ci`, `npm test`, and `npm start` from `apps/desktop`. The app uses a private, persistent browser profile with a sandboxed renderer, no Node bridge, and a top-level navigation restriction to the production issuer. Pop-up links open in the system browser.

## Mount regular account files on macOS

Sign into the desktop app and choose **Go → Mount Files in Finder**. Finder opens a read-only network volume with your regular personal files and folders. Use the dashboard to upload, rename, move or delete files. Secure and hidden folders, shared files, and app containers are excluded. Eject the volume in Finder or choose **Go → Disconnect Finder**. Closing the app window or switching accounts closes the connection.

The desktop process opens an authenticated WebDAV listener on IPv4 loopback only. It hands Finder an ephemeral credential through standard input, checks the active desktop session on each upstream request, and only requests the read-only account file view. The issuer enforces normal account authorization and excludes secure descendants even when the desktop dashboard has unlocked a secure folder. The volume is streamed from the server and requires connectivity. macOS may cache file content while the volume is mounted.

## Verification

A synthetic volume was mounted on macOS and read through the operating system. Automated checks cover same-origin navigation, read-only WebDAV requests, local authentication, partial file reads, and server-side exclusion of protected descendants. Live account mounting and Windows and Linux desktop runtime checks require target-device verification.

## Planned Finder writes and secure folders

The active mount remains read-only. Implement ordinary read/write access before extending the mount to secure folders.

- Implement and test WebDAV write locking, destination preconditions, directory creation, file writes, replacement, move/rename and deletion on a real macOS mount. Reuse account quota checks and resumable uploads. Validate Finder's temporary-file saves, interrupted writes and concurrent dashboard edits. [WebDAV standard](https://www.rfc-editor.org/rfc/rfc4918.html)
- Give the first-party mount a separate account- and mount-bound authorization context. Keep secure folders out of lists until explicitly revealed and bind unlock approval to the mount, operation and folder. Recheck access server-side when listing, downloading, renaming or deleting. Keep the existing rules for third-party apps.
- Treat creation with the exact hidden-folder passphrase as a reveal request. Match against the protected folder in the requested parent and avoid exposing its name or passphrase in logs. Deny automatic background unlocks during Finder discovery or indexing.
- Send passkey prompts to the X-Center ID website and PIN prompts to the X-Center ID desktop app. Retry an open after approval. Require fresh confirmation for a secure-folder rename or deletion and bind the chosen destination or destructive action to that confirmation. Invalidate mount approvals on disconnect, account switch or expiration.
