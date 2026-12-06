# Native macOS File Provider migration

Status: **planned; the installed desktop preview is still WebDAV**. The user specifically selected Apple's File Provider approach, not a separate folder of aliases, not rclone, and not a third-party paid mount product.

## Required experience

- A real X-Center ID cloud provider appears under Finder **Locations**, using Apple's native File Provider sidebar symbol. Each of the desktop app's at most three saved accounts is a separately scoped domain named by username (stable domain identifier derived from account ID, not username).
- That account domain root contains actual personal files and folders, not an "Account files" alias. App container display entries coexist with personal files. The underlying app-container namespace is not separately browsable as duplicate generic folders; use hidden backing paths and native branded aliases where supported, or direct provider folder items with supported custom icon metadata. Confirm actual rendered dynamic app icons on the target OS; static FolderBadge decorations alone do not establish dynamic app icon support.
- Ordinary contents are downloaded on demand by the OS, with cloud status indicators and normal Finder editing, rename, move, delete and upload. Developer-readable app collections appear as revisioned JSON records under their app container; ordinary linked users see only Browseable files and may edit only Editable files. No service-storage or other-user access.
- Preserve existing background and launch-at-login preferences. Account switching does not disconnect other domains; logout/revocation removes the affected domain's access.
- No duplicate local data copies managed by Electron. File Provider owns materialization of ordinary files, disk eviction, and synchronization. The service must not disguise a plain Favorites folder as a cloud domain.

## Technical approach and release boundary

Use a native macOS app extension implementing `NSFileProviderReplicatedExtension` and `NSFileProviderEnumerating`, with a native domain manager helper and a supported sidebar icon. The host remains Electron for the dashboard. Build in a separate native macOS target in the existing desktop package, preserving Windows/Linux. The existing package is ad hoc signed; a true installed extension must be tested with the correct signed host and extension identities, entitlements, provisioning and OS approval. Local Command Line Tools include FileProvider headers and Swift, but there is no usable local xcodebuild installation. GitHub's existing macOS runners can compile the new native target. An Apple Development signing identity is available locally; do not assume it authorizes a public Developer ID release or that a matching app-group provisioning profile exists. Confirm the required signing strategy before changing established distribution identity.

The extension must **not** receive the browser cookie jar, passwords, or OAuth credentials. Reuse the host's strict per-account access layer through a local authenticated broker, with separate short-lived domain-scoped grants and OS-controlled app-group or native IPC access. The broker revalidates the saved session on every operation, including cached metadata. Do not publish a new LAN listener. Store grants through an appropriate signed shared Keychain/app-group mechanism; do not persist tokens in ordinary files. Remove or invalidate grants and domain access on logout/account lock.

Map stable item IDs, parent IDs, names, modification times, content versions, capabilities and fingerprints from the existing personal, app binary and record APIs. Use the existing chunk transfer and revision preconditions, and add an account-scoped incremental change journal/sync-anchor protocol where needed. Include pagination, changed/deleted items, snapshot recovery when anchors expire, conflict errors, resumable uploads and explicit unavailable status rather than reporting missing/empty files. Separate metadata enumeration, content download, create, modify, delete and rename; never infer deletion merely from a transient enumeration failure.

### Protected folder decision

File Provider is a **replicated** filesystem: ordinary content may remain materialized on disk after it is opened. Apple's eviction API can fail for pinned/open or non-evictable items. Do not materialize decrypted secure/hidden folder descendants as ordinary provider items or promise that forced eviction always relocks them. Preserve the separate session-bound protected-folder workflow and expose a controlled first-party entry point to that workflow from the provider. Only introduce native secure-folder materialization after designing and testing a mechanism that preserves the existing lock, hiding, credential, and cache guarantees. The proposed provider must never give third-party apps access to protected contents.

## Verification gates

1. Protocol and fixture tests for account/domain isolation and no credential leakage, revision conflicts, record policy, and expiry/revocation; build and code-sign host and extension using the appropriate team.
2. Register two isolated domains through `NSFileProviderManager`, verify Finder **Locations**, desktop icon, direct root item hierarchy, actual branded app items and account naming; verify on-demand materialization, status badges, disk use and concurrent edits.
3. Test account switch/signout, offline reconnect and failed server/disk paths, background startup, and protected-folder approval/lock isolation. Confirm domain removal never deletes remote data and does not discard pending edits silently.
4. Do not retire the working WebDAV fallback or call the feature complete until the actual installed domain passes. Existing 1.3.0 local branded group is a temporary fallback, not the requested final interface.

Official references: [Replicated File Provider](https://developer.apple.com/documentation/fileprovider/replicated-file-provider-extension), [macOS synchronization WWDC](https://developer.apple.com/videos/play/wwdc2021/10182/), [Finder sidebar icon](https://developer.apple.com/documentation/fileprovider/setting-the-finder-sidebar-icon), [Item decorations](https://developer.apple.com/documentation/fileprovider/nsfileprovideritemdecorating), [Eviction limitations](https://developer.apple.com/documentation/fileprovider/nsfileprovidererror/code/nonevictable).
