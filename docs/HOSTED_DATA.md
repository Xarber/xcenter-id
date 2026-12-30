# Hosted application database

The identity service provides encrypted JSON storage for active registered apps. This is separate from account files, the historical sample-data store and the internal identity database. Its entry point is `services/api/application-data.mjs`; storage is `app-data.sqlite`, encrypted with a dedicated HKDF-derived key. Never upload or execute arbitrary SQL or database files.

## Namespaces and credentials

An app's user access token needs the `app_data` scope. The server resolves its actual client and account from the provider, checks the active registration and current grant, and never accepts a caller-supplied owner. Public native clients use the same supported data scope with PKCE and verified HTTPS callbacks.

Administrator-verified publishers can create one-time backend keys from the application's database page after passkey confirmation. Only a SHA-256 digest is stored. A key is scoped to one app and its app-owned namespace. It cannot impersonate a user, access user-owned private records or another app's database. Keep it off mobile clients. Replacing or revoking the key takes effect on the next request. Locking/deleting the publisher, restricting/deleting the app or removing app verification disables app-owned database access and public reads.

All active registered apps can use private, user-owned storage with `app_data`, including before administrator verification. Service keys, anonymous public records, and publishing cross-app collections require verification. User-owned storage is charged to the user’s quota.

## Record API

Record reads and list entries include `sha256`, the lowercase SHA-256 of the UTF-8 JSON bytes stored for the record's data. The hash excludes the ID, revision and visibility or sharing flags. Object field order and array order follow the stored JSON. Normal reads, public and delegated reads, and container record metadata use the same digest. The file hash instead covers the uploaded bytes. Use IDs for lookup and revisions for optimistic concurrency.

- `GET /v1/apps/:client/data/:collection` lists the caller's records and records explicitly shared with that caller in the same app.
- `GET /v1/apps/:client/data/:collection/:id` reads one authorized record.
- `PUT` on a record requires JSON `{data, public, readers?}`. `public` is mandatory; it never defaults to public. `readers` is an optional list of at most 50 recipient usernames, all of whom must already have linked this app.
- `DELETE` removes only the caller's record. Recipient read access does not grant write or deletion permission.
- Writes require `If-Match: "0"` for a new record or the current quoted revision for an existing record. Stale revisions fail rather than overwriting newer data.
- `GET /public/apps/:client/data/:collection[/:publicId]` is anonymous and read-only. Only explicitly public records appear.

Collection and record identifiers are bounded names, not filesystem paths. User-owned, app-owned and cross-app namespaces remain separate. Public/shared IDs are opaque and bound to the app with HMAC, preventing a stable global user identifier from leaking between apps. Each response contains at most 100 records and an optional `nextCursor`; follow it without constructing a cursor manually.

Payloads are limited to 60 KB and requests to 64 KB. Quotas account for payload, a 1 KB record overhead and reader ACL overhead. Administrators can change the service database capacity from 1 MB to 100 TB, down to its current usage. User-owned records follow the account capacity described below. A quota is not a disk reservation; writes also stop when host storage has less than 256 MB free. Service-level capacity planning remains necessary.

AES-256-GCM authenticates the client, owner, collection, ID, revision, public flag and reader list. Explicit reader ACLs are bound into the encrypted record context. An ACL-index alteration alone cannot expose a private record. Ordinary users cannot alter those indexes through the API.

## App-to-app permissions

A verified publisher first enables collection names for sharing. A destination app declares exact `{source, collection, label}` requests through its database settings. Only collections offered by an active verified source can be requested. The consent screen shows both the label and the actual source/collection, with independent switches.

The user must grant each request. Grants permit reads of that user's own authored records, never writes, another user's records, incoming private messages, or app-owned backend records. The provider still requires `app_data`. Permissions can be changed in Permissions; unlinking either app deletes its hosted-data grants. Removing a publisher's shared collection deletes that collection's grants. Restriction/verification checks are live and cannot be bypassed by an existing token.

Management endpoints are `/account/app-storage/:registrationId` and `/account/app-data-permissions`. They require the first-party account session and mutation-origin checks. Backend key and database settings changes require recent passkey confirmation. Only administrators can change capacity.

## Public profiles

`/public/profiles/:username` exposes only name fields the user explicitly publishes. Profile pictures have a separate opt-in and `/public/profiles/:username/avatar` route. No fields are public by default; email and exact birthday are never available through this interface. Lock/deletion hides the profile. Public-profile settings exist on native and web.

## Limits and evidence

The API supports bounded JSON collections and private recipient sharing, not arbitrary SQL, custom server execution, background functions, search indexes or a complete push/real-time messaging service. Apps may poll the authorized collection API. Account recovery, authentication and native package installation remain separate concerns.

Regression tests cover app/user isolation, private/public reads, cross-app grant/revocation, recipient-only messaging, stale writes, backend key isolation/revocation and restriction. Native installed-device use and production verification are tracked separately in ACTIVE_TASKS.md. The new database must be included in online snapshots and restoration with the same protected profile key; never restore the database without its key.

## Account containers and service storage

The normal user-token route stores records in the owner's account container for that app. For example, a user's Velunivo backup uses that user's account capacity and is listed under Velunivo in Account → Storage. The app's backend key uses the separate service database namespace and counts against the app's service quota. Service data includes publisher-owned catalogs and other records owned by the service. A user's record still belongs to the user when they grant reader access or mark it public.

The existing encrypted records already carry the app and owner IDs, so this accounting change preserves IDs, revisions, permissions, payloads, and API paths. Existing records are counted under their owner immediately. Writes that increase usage are blocked when the corresponding quota is full. Reads and deletions remain available. Both namespaces share the encrypted SQLite storage engine. The account quota covers hosted records, account metadata, mail and files. This change does not relocate records to a different physical volume.

Unlinking deletes that app's hosted records and files from the user's account, removes its incoming and outgoing grants and ends its account access. The publisher's service records and other users' records are outside that deletion. The app storage capacity editor in Administration changes the publisher service database quota. The developer page shows usage without providing a capacity editor.

## Cross-app consent and read-only account folders

Permissions use one database read for the two apps’ current status and reader trust. For a single synchronous list, the server resolves each publisher’s exported collections, status and link once. No account or access decision survives the response. The registry retains up to 1,024 public icon paths, with no image data, keyed by immutable app registration. It still reads the current name, registration status and local-host flag. [SQLite data versions](https://www.sqlite.org/pragma.html#pragma_data_version) and [local change counts](https://www.sqlite.org/c3ref/total_changes.html) invalidate the paths on writes from either connection. Transactions bypass this cache.

A Files listing reads the account’s container preferences once, including the fallback for older accounts. Linked app status, access and record eligibility remain per container. Opening a container rechecks ownership, account state, link and developer preference. A visible size or icon cannot grant access to data.

The first page of the public app directory is limited to 200 rows. It is never the source of truth for a user's permissions. The API selects the account's linked clients with sharing requests, including those outside that page. It checks both links, current access policies, publisher status, reader trust and the live collection list before showing enabled access. The sign-in screen reads existing decisions only for the app requesting sign-in. Developer storage settings select active eligible publishers with exported collections, regardless of their position in the directory. All icon and verification reads use the current registry. Presentation data is discarded after the synchronous operation so changing a grant or restricting an app takes effect on the next read.

Cross-app requests are grouped under the linked publisher's name and current icon. Requests from an unlinked publisher are declined. The issuer omits switches for them, ignores submitted approvals for them, and checks the link again on every read. Linking the publisher later makes it possible to approve the request. Unlinking clears associated cross-app grants.

All linked app containers containing data appear by default in account Files with their total size. Settings → Show all app containers can hide containers with no browseable content; it never hides browseable files. Developer Apps → Show my apps’ records enables private records and non-browseable files only in the developer’s own linked account for their own active app. It does not grant access to anyone else’s records, and service storage remains separately authorized. Existing legacy enabled preferences initialize the account-wide developer setting; the per-app visibility switch is retired. Record writes continue to use revisions and preserve sharing settings. The first-party `GET/POST /account/file-container-preferences` reads or updates one boolean (`showAll` or `developerRecords`) using the signed-in account and mutation intent. Older per-app visibility writes are compatible no-ops.

The dashboard Permissions directory lists linked apps. Applications declare cross-app collection requests under their own registration and X-Center ID presents the eligible requests in sign-in and reauthorization. Incoming and outgoing sections show the other app and a switch for each request. The dashboard no longer creates arbitrary cross-app grants. Active linked apps retain private user-container storage before verification; app-owned service storage still requires verification.


## Developer permissions and configuration

Open a registered app and choose **Manage app storage** or **Manage sharing requests**. To publish data for user-approved cross-app reads, a verified app adds collection names under **Published collections**. To request access, select a source app and one of its published collections under **Permissions requested from other apps**. Enter a user-facing title. An optional permission name uses lowercase letters, digits, underscores or dashes. The optional description and icon appear in consent. The source client ID and collection remain the access key. Removing a collection or a request revokes matching cross-app grants.

**App configuration** exports editable JSON from the selected registration. Start from its exported document, edit it, and apply it after confirming your identity. The version 1 fields are:

| Field | Format |
| --- | --- |
| `profile` | `name`, `description`, GitHub `repository` URL or empty string, exact `callbacks` array, and `icon` containing base64 PNG/JPEG or `null`. |
| `requirements` | `email` and `age_range` booleans. Clients must request active required scopes. |
| `access` | `private`, `allowRequests`, and `readerTrust` set to `secure`, `verified`, or `any`. Allowlisting stays in the app access screen. |
| `storage` | `shared` array and `requests` array. Retired `showInFiles` input is ignored for compatibility. Pending registrations export `null`. |

A request has `source` (source client ID), `collection`, and `label` (the title). Optional fields include `name`, `description`, and `icon` selected from `records`, `folder`, `photo`, `calendar`, `location`, `heart`, and `shield`. Service storage and publishing require app verification, as does showing app folders in Files. Profile changes retain the verified callback origin and require app re-verification. The document excludes credentials, app approvals, user grants, capacity and database contents. Import applies to the selected registration only. Activation and consent still use their own flows.

The first-party configuration route is `GET /account/developer/apps/:id/configuration`, returning `{ configuration, revision }`. The portal sends that revision with the updated configuration in a first-party `PUT`, requiring a recent passkey confirmation and rejecting stale edits. Registration and data settings are committed together. OAuth relying parties continue to use the documented authorization and data endpoints.


## Backups and encryption

[App snapshots](APP_SNAPSHOTS.md) capture a linked user's records, files or a selected subset. They share unchanged stored data across snapshots and expose a backup ID and SHA-256 manifest fingerprint. [Encryption and ADP](https://id.xcenter.it/docs/encryption) describes standard storage and the protected-storage compatibility declaration.

### Listing records with many users

The app-data store merges the caller’s own records with a covering index of recipient addresses. A request to a different app continues to read the authorized owner's records only. Public addresses have a separate, published-only index. The ordered reader projection is backfilled transactionally on the first open and maintained by the existing grant insert/delete operations, including writes from the previous server. The five-column grants table remains authoritative. Never mutate the projection directly or use it alone to decide access. The query also checks the actual grant, the sender's availability and the authenticated reader list before returning a record.

Always follow `nextCursor` until null, even on a short or empty page. For example, suspended authors may occupy a page. An unavailable boundary uses an encrypted continuation tied to this client, collection, owner and read scope so it cannot disclose a hidden record name. Existing plain address cursors still work. Existing clients must send the returned value using normal query-string encoding. A downgraded server may reject a newer encrypted continuation. In that case restart the list from page one. The 100-item limit, revision checks and record contents have not changed.

### Transactional quota totals

The first open of an upgraded app-data database sums existing record charges and committed file sizes by owner and client. SQLite triggers keep those counters in the transaction that creates, restores, resizes, reclassifies or deletes each item. Empty files continue to cost one byte while visible bytes use their actual size. Active upload reservations, retained snapshot contents, tracking and other account usage are calculated separately. The app-service owner remains isolated by client. Older server writes continue to maintain the same totals. Keep using inserts with explicit conflict updates and explicit deletes, never replace-by-deletion.

Before switching a deployment, open the candidate on a private copy of the snapshot and run `node services/api/check-app-storage.mjs /path/to/copy/app-data.sqlite`. It reads only the copy, compares both sets of totals with the original rows in both directions and checks sharing order. A failure blocks the switch. Keep the originals and isolate any discrepancy. Only rebuild the derived tables on a separate staged copy, then repeat the check. Startup recreates a projection with missing triggers in one transaction. It does not repair corrupt source content.

### Private record names and page order

The public record contract is unchanged. Record IDs, shared addresses, visibility, hashes, revisions and quota charges survive the [protected-name conversion](ADVANCED_DATA_PROTECTION.md#app-record-names-and-backup-selections). A protected database uses keyed index order. There is no alphabetical guarantee for records. Pass back the exact cursor for the same app, owner, collection and visibility. At a storage format change restart any unfinished enumeration from page one and reconcile by ID. Display order is a client choice. Developer-defined public permission names, including any exported collection names, are still part of the authorization catalog. Use generic labels there.

### When a write finishes

A successful record response follows durable commit. Small private account writes for the same app and account can share the next SQLite commit (up to eight at once). Each still has its own authorization, savepoint, revision and quota check. A conflicting revision returns 409 and a lost grant returns 401 independently. Larger private values, address-dependent grants, shared records and dashboard edits keep individual transactions. Service writes with no recipients use their own app-specific batches. The API, hashes and storage charges stay the same.

## Developer downloads of service data

The developer dashboard lists collection names, record IDs, file names, sizes, revisions and hashes for the owner of the verified app. Downloads from `/account/app-storage/:registration/browse/:collection/:id` and `/account/app-storage/:registration/files/:id` are encrypted age v1 attachments. A record becomes `id.json.age`. A file gains a final `.age` extension. Preview and editor query flags grant no additional access. Metadata queries return descriptors. The reported size and SHA-256 describe the original content. Each download is encrypted separately and will have a different hash.

The export identity belongs to one app. Only the server operator can derive it. On a private recovery host with the correct private identity configuration at `AUTHNJS_OIDC_CONFIG`, run `node services/api/recover-service-key.mjs CLIENT_ID /private/new-identity.txt`. It creates a new file accessible only to its owner. The identifier is the OAuth client ID, not the registration UUID. Use an age-compatible client, for example `age --decrypt -i /private/new-identity.txt -o restored.json record.json.age`. Protect this identity like a backup key. Anyone holding it can decrypt every export for that client made with the corresponding server key. Never send it in an API response, an issue, a log, or a chat. Preserve the old recovery material when rotating server keys.

The app's own trusted backend continues to receive JSON and original file bytes through its service credential on the existing v1 endpoints. Only the verified owner can issue that credential after confirming identity. An administrator's capacity controls convey no database credential. Personal containers and explicitly published data keep their existing rules. These exports protect downloaded copies. They do not conceal plaintext from a service with legitimate API access or from an operator who controls the server and its keys.
