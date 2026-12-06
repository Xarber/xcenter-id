# X-Center ID desktop

The desktop app for macOS, Windows and Linux is an Electron client for the production account dashboard. It shares account management, devices, apps, files, and mail with the hosted dashboard. Its Go menu opens each of those destinations and Settings.

Sign in normally from the desktop app. You can also choose **Sign in on another device**, then scan the code or open approval in your default browser. Approval creates a session in the desktop app. Your browser and desktop app keep their own sessions.

## Desktop previews

The [desktop preview workflow](https://github.com/Xarber/xcenter-id/actions/workflows/desktop-preview.yml) in the X-Center ID repository creates Apple Silicon and Intel macOS DMGs, an x64 Windows installer, and x64 Linux AppImage and Debian packages. The Mac previews are not notarized. Each build artifact includes SHA-256 checksums and the exact source commit.

For local development, run `npm ci`, `npm test`, and `npm start` from `apps/desktop`. The app uses a private, persistent browser profile with a sandboxed renderer, no Node bridge, and a top-level navigation restriction to the production issuer. Pop-up links open in the system browser.

## Mount regular account files on macOS

Sign into the desktop app and choose **Go → Mount Files in Finder**. Finder opens a read-only network volume with your regular personal files and folders. Use the dashboard to upload, rename, move or delete files. Secure and hidden folders, shared files, and app containers are excluded. Eject the volume in Finder or choose **Go → Disconnect Finder**. Closing the app window or switching accounts closes the connection.

The desktop process opens an authenticated WebDAV listener on IPv4 loopback only. It hands Finder an ephemeral credential through standard input, checks the active desktop session on each upstream request, and only requests the read-only account file view. The issuer enforces normal account authorization and excludes secure descendants even when the desktop dashboard has unlocked a secure folder. The volume is streamed from the server and requires connectivity. macOS may cache file content while the volume is mounted.

## Verification

A synthetic volume was mounted on macOS and read through the operating system. Automated checks cover same-origin navigation, read-only WebDAV requests, local authentication, partial file reads, and server-side exclusion of protected descendants. Live account mounting and Windows and Linux desktop runtime checks require target-device verification.
