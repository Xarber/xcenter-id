# AuthNJS replacement API

[Tracked items](TRACKED_ITEMS.md) covers app permissions, updates, history, sharing and alerts.

The maintained identity and storage provider runs under `services/api`. Use the [hosted developer guide](https://id.xcenter.it/docs) and [SDK reference](https://id.xcenter.it/docs/sdk) for app integration.

## Implemented HTTP contracts

| Feature | Entry points |
| --- | --- |
| Sign-in and device authorization | Discover the issuer's OAuth, token, UserInfo and device endpoints via `/.well-known/openid-configuration`. See [identity](IDENTITY.md). |
| App records and cross-app reads | `/v1/apps/:client/data`. See [hosted app data](HOSTED_DATA.md). |
| Files and metadata | [Account file transfers](#dashboard-file-transfers) and [app container files](APP_CONTAINER_FILES.md). |
| Incremental backups | `/v1/apps/:client/backups`. See [backup operations and SHA-256 metadata](APP_SNAPSHOTS.md). |
| Friends and shared files | See [Friends and delegated sharing](FRIENDS.md). |
| Encryption | [Encryption and ADP](https://id.xcenter.it/docs/encryption). |
| Registered-app settings | [Developer permissions and configuration](HOSTED_DATA.md#developer-permissions-and-configuration). |

## Development and configuration

Run `npm ci` and `npm test` from `services/api` with Node 24. See the [deployment runbook](operations/XCENTER_ID_PRODUCTION.md) for the maintained production issuer. The following variables belong to the standalone service entry point and isolated compatibility testing.

| Variable | Meaning |
| --- | --- |
| `AUTHNJS_ISSUER` | Exact HTTPS issuer |
| `AUTHNJS_JWKS_URL` | Trusted issuer key-set location over HTTPS |
| `AUTHNJS_USER_SCOPE` | Scope issued exclusively for authenticated end-user grants |
| `AUTHNJS_AUDIENCE` | AuthNJS data service OAuth audience |
| `AUTHNJS_CONSOLE_CLIENT` | Registered account console client ID |
| `AUTHNJS_DEVELOPER_CLIENT` | Separate confidential developer portal client |
| `AUTHNJS_DATA_KEY_HEX` | 32-byte encryption key injected from secret storage |
| `AUTHNJS_DATA_DIR` | Dedicated, operator-owned storage directory outside the checkout |
| `AUTHNJS_PORT` | Loopback port, default 8787 |

The service listens on loopback and requires a trusted TLS reverse proxy for remote access. A single SQLite database is appropriate for local development and the isolated slice. Cross-host storage, multi-instance deployment, credentials, rate limiting and operational controls need review before launch.

## Verification and upcoming work

The [test guide](TESTING.md) describes current regression checks and [active tasks](ACTIVE_TASKS.md) records unresolved work. [Deployment evidence](operations/XCENTER_ID_PRODUCTION.md) distinguishes isolated tests from live production checks.

## Hosted app database and public profiles

[HOSTED_DATA.md](HOSTED_DATA.md) is the maintained contract for `/v1/apps/:client/data`, read-only `/public/apps/:client/data`, `/account/app-storage/:registrationId`, `/account/app-data-permissions` and public name/photo profiles. `/docs` publishes installation and integration guidance. These APIs do not expose the identity database or accept SQL.

### Linked sign-in grants

`GET /account/connected-apps/:client/permissions` returns `{permissions}` for the first-party account's linked app. Each permission has a `scope`, `enabled`, `required`, `canEnable`, and, for a shared email, `address`. `PUT` takes `{scope, enabled}` and requires an authenticated first-party session and mutation intent. The server only permits changes to previously encountered, optional scopes. Changing access cannot withdraw claims the app previously received. Restore or new access may require app reauthorization to issue a token containing that scope.

`GET/POST /v1/developer/profile` supports an optional `githubProfile` HTTPS URL to a single GitHub username. Omitting it preserves the current value, and an empty string clears it. Changing it or the display name resets developer verification. The admin developer review uses this profile link, while the registered application's own repository remains separate.

## Dashboard file transfers

The first-party dashboard starts a transfer with `POST /account/files/uploads` and a JSON object with `name`, `size` in bytes, and optional `folder`. The response contains the transfer ID and `chunkSize`. Send consecutive chunks to `PUT /account/files/uploads/:id` with the byte `position` and base64 `content`. Commit with `POST /account/files/uploads/:id` after every byte is received. Cancel with `DELETE /account/files/uploads/:id`. Repeating an already accepted identical chunk or successful commit is safe. Idle reservations expire after one hour. A small storage floor is charged for an empty file. Existing inline uploads and downloads remain compatible.

The first-party dashboard uses `GET /account/files/:id?offlineDescriptor=2` before and after each ordinary download. On reconnection `POST /account/files/offline-leases` checks `{owner, ids}` (1–64 distinct file IDs, 4 KiB input) with the dashboard session, normal mutation approval and account binding. It returns `{owner, leaseExpiresAt, items}` in request order. Each item contains `{id, available:false}` for missing, foreign, inaccessible or protected content, including unlocked secure folders. Accessible items add `folder`, `size`, `storage` (`music` or `file`) and indexed `sha256` to `{id, available:true}`. A null digest defers renewal. The endpoint does not read media or mint credentials. Delegated, shared and mounted access do not qualify. See [offline copies](OFFLINE_MUSIC.md#renewing-access-to-kept-downloads).

`GET /account/files/destinations` lists owned folders and their parents for the move picker. `PATCH /account/files/:id` and `PATCH /account/files/folders/:id` accept a destination `folder`, with `null` for the root. Folder moves reject cycles and paths deeper than the existing folder limit.

`GET /account/switcher` lists browser sessions available in that browser, and `POST /account/switcher` selects one of the protected cookie’s slots. `POST /account/delete` requires a recent authentication and the active profile username as `confirmation`. It immediately revokes access and schedules durable cleanup across stores. The appliance operator identity cannot be removed until its role is transferred.

For folder deletion, the current dashboard sends `DELETE /account/files/folders/:id?recursive=1` after confirmation. The transaction removes the owned subtree, shares, data chunks and unfinished reservations. The legacy request and delegated clients retain empty-folder deletion.

The signed-in browser can start a second login or signup by including `addAccount: true` and the first-party request header in both phases. The passkey challenge and any emailed code are bound to the current browser session. Successful sign-in parks the previous session within the existing three-account cap.

### First-party device sign-in

`POST /account/native/qr` is a private dashboard endpoint. It belongs to the identity service, outside the delegated app SDK. The native account manager sends JSON without cookies or a bearer token. A browser origin is rejected. All responses are non-cacheable.

- `action: "start"` takes the base64url SHA-256 `challenge` of an in-memory random verifier. The response has `state: "waiting"`, an opaque `request`, a six-digit `code` string, a PNG data URI in `image`, and `expires` in Unix milliseconds. The approval lasts at most three minutes.
- `check`, `cancel` and `finish` each require the private request handle and original verifier. A separate signed-in user action through the device review or account approval route is required. A check may return `waiting`, `ready`, `denied` or `expired`. Cancellation consumes the request.
- Only a successful `finish` returns `state: "complete"` with an independent native session token. The original signed-in session must still be valid. Restart after a failed final handoff. Never treat approval as proof of recent passkey authentication.

Registered apps continue to use delegated authorization and their own device grants. See [the security model](SECURITY.md#device-approval-for-the-first-party-mobile-dashboard).

### Administration list pagination

`GET /account/admin/accounts?page=2&size=25&q=example` requires a recent administrator session and returns `{accounts,total,page}`. Sizes are 10, 25, 50 and 100. The optional filter matches part of a username, ignoring case. Out-of-range page numbers select the last available page. Older clients that omit paging fields still receive the previous capped response.

Grouped administrator search keeps the requested page and a fallback last page while counting matches. It yields between directory, app and support batches so unrelated requests can run. A revoked, replaced or expired administrator session discards the results. Counts reflect a live directory that can change between batches. Refresh before acting on changes. Each administrative write still checks access independently.

User search matches usernames, handles and display names. For a username match the service counts the result without reading the encrypted profile into JavaScript. Other rows still need the display name for matching. Only the account ID and username are kept for each candidate on the requested or final page. Before returning a title the server checks that both still identify the same visible profile. It omits a changed row that no longer matches. It never maintains a persistent or shared plain-text search index. The scanner releases SQLite cursors before yielding, with limits on rows, envelope bytes and elapsed processing time. These limits apply to work per batch, not total directory size.

## Administrator capacity and sign-in choices

See [Storage defaults](STORAGE_DEFAULTS.md) for role and confirmation requirements, cohort behavior and reset operations. The two policy endpoints are first-party administrator APIs. Username sign-in and mail-code settings are described in [Identity](IDENTITY.md#username-sign-in-and-email-codes). Third-party apps use registered OAuth instead of collecting passkeys or email codes.

### Photo library folders

`POST /account/files/folders` (or the delegated folder endpoint with file-write scope) accepts optional `kind: "photos"` alongside the existing name, parent and first-party secure-folder configuration. Omitted or `"regular"` creates an ordinary folder. Listings, breadcrumb entries and move destinations include `kind: "photos"` for photo libraries; older regular folders are unchanged. The type is part of the encrypted folder envelope and survives rename, move, lock changes and hiding. A photo library is a leaf folder: no nested folders or ordinary documents. Supported raster file extensions and signatures are checked on inline uploads, resumable commit, moves and renames; this is format screening, not a guarantee that every image will decode. Originals are never re-encoded on the server. The normal quota, transfer integrity/hash, ownership and secure-folder checks apply. First-party `GET /account/files/:id?preview=1` returns a no-store JSON object containing a bounded, separately generated JPEG thumbnail as base64. The original remains unchanged; preview access is checked again after decoding. Decoding is bounded to 32 MB, 40 million pixels and two concurrent requests. Unsupported/oversized previews fall back to a photo icon and the original remains downloadable. Apps do not have access to secure or hidden libraries or their previews.

For an in-app photo viewer, first-party `GET /account/files/:id?preview=full` returns the same no-store response shape with a rendition up to 2048 pixels (original unchanged). The same permission recheck and decode resource limits apply.

### First-party folder conversion and desktop confirmations

See [Photo libraries](PHOTO_LIBRARIES.md) for `PATCH /account/files/folders/:id` with the exclusive `kind` field (photos/regular), atomic type validation and authenticated JPEG rendition behavior. These management operations are not delegated SDK permissions.

Desktop management uses `POST /account/reauth/desktop` and `POST /account/reauth/desktop/status` for an account-bound, short-lived one-use confirmation. A folder-scoped proof may be issued for a desktop folder ticket; it cannot be redeemed as ordinary account reauthentication or transferred to a different folder/session. Existing native confirmation remains separate. Desktop folder requests/status/cancellation use the existing first-party `/account/files/finder` route; cross-account or stale tickets are rejected. Browser confirmation requires same-origin mutation intent, and no app or Finder credentials can redeem a scoped browser proof.

## Encrypted server-side file listings

`services/api/user-file-index.mjs` stores a derived name, format, digest and Finder revision in an authenticated envelope in the same server database as the file. The projection is bound to the owner, file, size, creation time and folder. It is populated from authenticated content on demand. A rename, replacement, move or removed digest invalidates the entry. Changing the detector requires invalidating the old projection or changing its binding version. Data, permissions and favorites remain authoritative in their own tables. Corrupt projections are rebuilt without modifying the original.

The final listing rechecks the caller, the folder chain and current membership after asynchronous work. During continuing changes the API retries twice, then responds with a temporary error instead of returning a partial folder. The index never goes to the offline store. Secure folders remain unavailable to delegated clients and offline listings. Downloads still verify their own content. No SDK call or permission changed.

For repeated reads of ordinary folders, groups of 16–32 complete authenticated descriptions can be resealed together under an ephemeral key in memory. The lookup digest includes the owner, folder and exact ordered IDs, timestamps, sizes and encrypted index entries. Every listing selects current members and favorites from SQLite and applies the current caller's response fields. Incomplete groups, secure folder trees and missing index entries bypass reuse. The cache holds at most 512 groups and 4 MiB of serialized ciphertext for at most 30 seconds.

Cold listings share only the repair of missing metadata for an identical owner and folder. The service processes up to 32 inline entries or 1 MiB per short transaction and yields between groups. Transfers use the existing asynchronous digest reader outside the transaction. Four repairs can run in parallel. At most 64 owners or folders wait, with up to 12 waiting jobs per owner and 64 simultaneous readers per repair. Saturation returns HTTP 429 with a two-second retry interval. Each reader constructs its own response. The low-space fallback validates the current encrypted revision before using temporary descriptors.

Library export checks the entry count and byte limit against the same SQLite snapshot used to read the authorized files. The snapshot ends before packaging or transmission. The endpoint rechecks access before sending the archive.

### Large accounts and folder counts

The file service derives two small SQLite tables in `user-file-inventory.mjs`. `user_root_files` indexes unfiled identifiers by owner. `user_folder_totals` holds the direct count, actual bytes and charged bytes for each nonempty folder, including the root. Empty files cost one byte while their displayed size stays zero. The service rolls up the current folder tree when listing it, with the original hidden-folder and client-specific exclusions. It reads names from authenticated storage and rechecks every candidate against its live owner and membership. No access grant, folder unlock, file body or name goes into either table.

Source writes and the counts share a transaction, including cascades and writes by the previous API. The first open builds both tables from existing rows. When space is tight the service keeps reading the source and retries setup at the next start. On a staged restore after opening the database, run `node services/api/check-file-inventory.mjs <restored-user-files-database>`. It compares both directions against source records in a read-only transaction. Stop promotion on a mismatch. Rebuild only the derived structures on a fresh isolated copy and repeat the check. Preserve the originals and prior working snapshot.

The public file API, response order, download limits and authentication checks are unchanged. Child listings start with the folder membership index. Finder conflict checks inspect sibling names incrementally. Library export checks count and size before loading payloads.

## Library favorites in development

Read `favorite` on each authorized account or app file in a listing and on its individual metadata response. It describes current library membership. Ordinary files return false. A favorite change leaves the file ID and SHA-256 unchanged, so refresh metadata independently of content. Older servers and incoming share descriptors may omit the field. Treat omission as unknown. Do not copy the sender’s preference into a recipient’s account or request write permission to read it.

```js
const { files } = await user.files.list({ folder: folderId });
const favorites = files.filter(item => item.favorite === true);
const current = await user.files.get(fileId);
const marked = current.favorite === true;
```

Swift, Kotlin and Dart clients read the same JSON property from list entries and `getFile` or `getAppFile` results. A delegated read does not grant favorite mutation, access to secure folders or access to another app's data.

## Dashboard reads

Authenticated GET requests to `/account/calendar`, `/account/reminders` and `/account/contacts` return `{owner, items: […]}` with resource IDs, tags and displayed fields. Their dashboard-only POSTs support conditional creation, edits and deletion. For journalled changes the dashboard can request a [compact acknowledgment](DAV.md#editing-and-privacy) containing only the owner and operation UUID. Delegated clients continue to use approved DAV collections. GET `/account/me` accepts `X-XID-Avatar: inline` for the dashboard's account-scoped offline profile. These routes do not replace delegated app APIs.

## Dashboard preview and queued upload changes in testing

A first-party Files listing includes detected `libraryKind` on ordinary file rows. A supported standalone file can use the existing read-only preview requests without joining a library. A library item can request `?thumbnail=1` for a bounded base64 JPEG in `preview`. Unsupported formats, unavailable covers, busy renderers and files above the 16 MiB thumbnail limit need a fallback. Photos keep their existing rendition route. The dashboard does not expose preview endpoints to delegated apps.

For queued first-party uploads the dashboard supplies `queuedOwner` on reservation, chunk write and commit. The server verifies the active account and destination on those writes. Keep using the normal delegated SDK upload methods in integrated apps.

### Library archive imports

Owner uploads of a [library archive](APP_CONTAINER_FILES.md#ordinary-account-library-archives) to ordinary Files use the validated upload filename without its final `.library` suffix. The server validates all members before inserting the library in one transaction. Finder uses the resumable upload endpoint and receives its transfer ID as the new folder ID. Web clients should use the folder ID returned by completion. Retrying completion with the same mount returns the same folder. A name conflict returns 409, an invalid archive or name returns 422 and oversized transfers return 413. Finder's preliminary empty write stays local until the real upload.

The dashboard can request `?thumbnail=1` for supported app-container library items under the same visibility rules as their originals. The API rechecks the live session, file version and library access after rendering. PDF thumbnails use the first page via a bounded Poppler process in the photo runtime. Keep a fallback when the renderer is unavailable.

An owner can query the resumable upload status after a lost archive import response. A matching completion receipt reports `committed: true`. Avoid restarting an upload after an ambiguous commit failure.

### Concurrent service record updates

For PUT requests using a verified app's service credential without any recipients, the API can commit up to eight ready writes for that one app together. The queue flushes on the next event-loop turn, on a client change or when it reaches eight entries. Each update checks the active service credential, registration, expected revision and current usage at execution. Each has a SQLite savepoint. A conflict rejects that update and successful updates are acknowledged only after the outer commit succeeds. A failed commit fails all affected requests. After an interrupted response, read the current revision before retrying.

User writes, recipient grants, deletes and file bytes retain their existing transaction paths. No change to the API schema, durability settings or access requirements is needed.

### Linked account selection

[Account Overview](SIGN_IN_GROUPS.md#issuer-protocol-for-account-overview) documents app-specific discovery and one-time redemption. A new link still requires explicit authorization. For an eligible existing link the issuer can return a code directly to the SDK. No group token or extra scope exists.
