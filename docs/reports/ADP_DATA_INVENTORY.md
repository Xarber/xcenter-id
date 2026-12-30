# ADP data inventory · 19 December 2026

[Required server-managed encryption](../operations/ENCRYPTED_STORAGE.md) covers persistent database pages, indexes and new backups in the current source, independently of optional client protection. Historical plaintext findings below remain relevant to old copies and to what a running server can see. Check the [release record](../ACTIVE_TASKS.md) for deployment evidence.


This inventory is step 1 of the Advanced Data Protection design in `docs/ADVANCED_DATA_PROTECTION.md`. It was derived from source in `services/api` on `testing` at commit `d43171f`. It is read-only analysis: no server was run, no database was opened and no data was changed. Every claim was checked against the code rather than the docs. Line references are `file.mjs:line` in `services/api`.

"Encrypted" below always means AES-256-GCM with a random 12-byte nonce, stored as `nonce ‖ tag ‖ ciphertext`. The AAD binds the row to the listed values. An attacker who swaps ciphertext between rows cannot get it accepted. The server holds every key except the protected vault's, so all "encrypted" data is readable by a running server and by anyone who has both a database copy and the config files.

### 21 December follow-up

The table below records the earlier audit. The account service now refuses missing or malformed profile keys before opening account storage. New connected-app and Internet Account labels use the existing metadata envelope with separate authenticated record kinds. Identifier lookups, grant checks, credential verification and revocation do not depend on reading names. Legacy profile, app and credential labels can now be migrated on a copy along with passkey, device and activity rows. See [the staging procedure](../ADVANCED_DATA_PROTECTION.md#rehearsing-a-server-metadata-migration). Production row counts and migration remain unverified. These changes address parts of gaps 3, 6, 8 and 12. They do not change who holds the server keys.

### 26 December follow-up

The lower tables still describe the starting point. [The copy rehearsals](../ADVANCED_DATA_PROTECTION.md) cover existing custom mail folders, DAV resource names, the account email directory, OIDC lookups, and now the three identity labels in the app registry. The 26 December backup passed a separate registry copy and readback. This is measured staging evidence, not a production conversion. Fresh keyed registries use the sealed format. Production upgrades need compatible readers and rollback first.

## Keys

| Key | Loaded from | Derivation | Protects |
|---|---|---|---|
| `profileKey` | `AUTHNJS_OIDC_CONFIG` JSON (account-web.mjs:65, :106) | Used raw | Identity profile envelope (accounts.mjs:186–212). Also the raw HMAC secret for email sign-in codes (accounts.mjs:158 → email-signin.mjs:45) |
| ↳ metadata key | HKDF-SHA256(profileKey, salt "", info `xcenter.account.metadata.v1`) (account-metadata.mjs:7) | HKDF | Passkey labels, device/session labels, activity subject+detail |
| ↳ files key | HKDF info `authnjs.files.v1` (account-web.mjs:164) | HKDF | Everything in `user-files.sqlite`. Also the HMAC key for secure-folder PIN and hidden-folder locators (secure-folders.mjs:25) |
| ↳ app-data key | HKDF info `xcenter.appdata.v1` (account-web.mjs:200) | HKDF | App records, app files and snapshots. Also the HMAC key for public record ids (application-data.mjs:539) |
| ↳↳ tracking key | HKDF(app-data key, info `xid.tracking.v1`) (tracked-items.mjs:51) | HKDF | Tracked item history |
| ↳↳ push keys | HKDF(app-data key, `xid.webpush.endpoints.v1` / `xid.webpush.sign.v1`) (item-push.mjs:7,12) | HKDF | Push endpoint URLs. The VAPID signing key is derived from this key, not stored |
| ↳ hosted DAV key | HKDF info `xcenter.hosted-dav.v1` (account-web.mjs:117) | HKDF | Hosted calendar/contact objects |
| ↳ DAV account key | HKDF info `xcenter.dav.v1` (account-web.mjs:127) | HKDF | External DAV account credentials |
| ↳ DAV friend key | HKDF info `xcenter.dav-friends.v1` (account-web.mjs:137) | HKDF | Friend↔contact links |
| ↳ contact-link key | HKDF info `xcenter.friend-contact.v1` (account-web.mjs:121) | HKDF | HMAC contact references returned to clients. Nothing stored |
| `storageKey` (identity) | `AUTHNJS_OIDC_CONFIG` (oidc.mjs:151) | Used raw | `oidc_objects.payload` (oidc-store.mjs:31). Also the raw HMAC key for review proofs (oidc.mjs:522) |
| `storageKey` (mail) | `AUTHNJS_MAIL_CONFIG` (mail-store.mjs:12; smtp-inbound.mjs:53; mail-client-server.mjs:5) | Used raw | Mail message bodies. Whether this has the same value as the identity `storageKey` depends on deployment (unverified) |
| `sampleKey` | `AUTHNJS_OIDC_CONFIG` (account-web.mjs:221) | Used raw | `sample-data.sqlite` records (store.mjs:28) |
| `AUTHNJS_DATA_KEY_HEX` | Environment variable (server.mjs:241–247) | Used raw | `authnjs.sqlite` records in the separate AuthNJS API process |
| `subjectKey` | `AUTHNJS_OIDC_CONFIG` (oidc.mjs:152–154) | Used raw | HMAC pairwise subject identifiers. No stored data |
| `cookieKeys`, `jwks` | `AUTHNJS_OIDC_CONFIG` (oidc.mjs:267) | n/a | Cookie signing and token signing. No stored data |
| Protected vault keys | Held by clients only | Client-side | `protected_objects.envelope`. The server stores opaque ciphertext and public signer keys |

Key custody observations:
- Every server key is a plaintext hex value in a JSON file or an environment variable, read at process start. There is no KMS/HSM, no key id inside envelopes and no server-key rotation code. The only exception is a version byte in store.mjs:33. Rotating a key would mean rewriting every row.
- Only the sandbox checks that the config sits outside the state directory (sandbox-config.mjs:29). Production code does not check where `AUTHNJS_OIDC_CONFIG` or `AUTHNJS_MAIL_CONFIG` live (unverified in deployment).
- `backup.mjs:9` copies only files matching `^[a-z][a-z-]*\.sqlite$` from the state directory. Backups therefore contain no keys unless the operator stores config in that directory (unverified).
- Some keys are used for two jobs: raw `profileKey` is both an AES-GCM key and an HMAC key; raw `storageKey` is both an AES-GCM key and an HMAC key; the files and app-data keys are each both an AES-GCM key and an HMAC key. No known break comes from this, but it is poor separation. Derive per-purpose subkeys.
- Without a profile key the shared profile writer refuses writes. Existing edit and rename callers also check the key. Files, app data, DAV and friends are turned off instead (account-web.mjs:115–200).

## Database files

All databases are in `AUTHNJS_DATA_DIR`:

| File | Opened by | Tables |
|---|---|---|
| `accounts.sqlite` | accounts.mjs:87 and modules sharing the handle or path; mail-store opens it read-only (mail-store.mjs:18) | 52 |
| `user-files.sqlite` | account-files.mjs:35 (account-web.mjs:163) | 14 |
| `app-data.sqlite` | application-data.mjs:27 (account-web.mjs:199). Also ATTACHed read-only-in-practice by the registry (registry.mjs:244) | 31 |
| `mail.sqlite` | mail-store.mjs:27 (account-web, smtp-inbound, mail-client-server) | 12 |
| `apps.sqlite` | registry.mjs:7 (account-web.mjs:166) | 17 |
| `oidc.sqlite` | oidc-store.mjs:6 | 1 |
| `sample-data.sqlite` | store.mjs:8 and friend-records.mjs:8 | 3 |
| `protected-vault.sqlite` | protected-vault.mjs:40. Sandbox pilot only (account-web.mjs:206) | 9 |
| `authnjs.sqlite` | server.mjs:245. A separate API process that also opens the registry schema on the same file (server.mjs:251) | 2 + 17 |

### accounts.sqlite

| Table | Holds | Encrypted at rest | Plaintext that remains | Notes |
|---|---|---|---|---|
| `identity_profiles` (accounts.mjs:119) | Name, birthday, age range, photo | given/surname, age range, birthday and JPEG photo sealed into `given_name` as `profile-v1:` (accounts.mjs:201–212). AAD `['authnjs.profile.v1', owner, username]` | `username` (unique index) | Legacy rows without the prefix are read as plaintext (accounts.mjs:190). New profile writes require the key |
| `accounts` (:91) | Account id, created | — | id, `name` (constant "X-Center ID" / "Deleted account", accounts.mjs:1139, :373) | Not user content |
| `passkeys` (:92) | WebAuthn credentials | `label` via metadata key, AAD `[prefix,'passkey',owner,id]` (accounts.mjs:1145, :991) | credential id, publicKey, counter, transports, created | Legacy labels stay plaintext until staged migration |
| `account_sessions` (:95) | Sessions | — | hash (SHA-256 of token), owner, times | Hashed token |
| `account_devices` (:97) | Device/session labels | `label` via metadata key, AAD `[...,'device',owner,hash]` (accounts.mjs:406, :574) | id, hash | Legacy labels plaintext |
| `account_activity` (:101) | Security activity log | subject+detail sealed into `detail`, AAD `['activity',owner,kind,created]`, with `subject` set to NULL (account-metadata.mjs:29–32; accounts.mjs:388) | owner, `kind`, `created` | Event type and time stay visible (doc agrees). Legacy rows plaintext |
| `connected_apps` (:106), `app_link_grants` (:110), `app_disconnects` (:115) | Which apps a user linked | — | owner, client, `label` (app's client_name, oidc.mjs:709), grant ids | Reveals app usage graph |
| `verified_emails` (:127) | User email addresses | — | `address` (PK), owner, time | Identifying; looked up by address |
| `email_verifications` (email-verification.mjs:40) | Pending verification | — | `address`; digest is SHA-256 of token | |
| `account_email_addresses`, `inbound_verifications`, `inbound_verification_results`, `inbound_verification_rates` (inbound-verification.mjs:16–20) | Email addresses and verification state | — | `address` columns; `hash` = SHA-256 token | |
| `email_signins`, `email_signin_preferences`, `email_signin_limits`, `email_signin_sessions` (email-signin.mjs:16–24) | Email sign-in | `digest` = HMAC(raw profileKey, ticket:code) (email-signin.mjs:45) | `address` in signins and preferences; `proof` = SHA-256 | |
| `email_signin_disabled` (accounts.mjs:157) | Flag | — | owner | |
| `signup_usernames` (:123), `retired_usernames` (:135), `username_change_requests` (:139) | Usernames | — | username, previous/proposed username | Change requests link old and new names until they are deleted (accounts.mjs:838) |
| `mailbox_aliases` (:131) | Mail aliases per app | — | local part, owner, client | Needed for routing |
| `account_flags` (:133), `account_restrictions` (:129), `account_entitlements` (:118), `account_storage_caps` (:126), `account_storage_resets` (:178), `account_deletion_jobs` (:136), `storage_default_history` (storage-defaults.mjs:6) | Status and quotas | — | All | Not content |
| `account_admin_events` (:137) | Admin audit | — | actor, target, action, time | |
| `session_confirmations` (:142), `native_confirmations` (:144), `native_confirmation_callbacks` (:151), `native_sessions`, `native_codes` (native-session.mjs:12–13), `native_device_*` ×4 (native-device.mjs:18–35) | Short-lived auth state | — | hashes, PKCE challenge, state, `target` | Short-lived and not user content |
| `mail_credentials` (mail-credentials.mjs:5) | IMAP/SMTP/DAV app passwords | password = scrypt(salt) | `label` (user-entered), owner, times | |
| `external_mail_limits`, `external_mail_global`, `external_mail_usage` (mail-limits.mjs:4–6) | Send counters | — | owner, counts | |
| `friend_invites`, `friendships`, `friend_requests` (account-friends.mjs:15–22) | Social graph | invite code stored as SHA-256 | owner/first/second/sender/recipient ids, times | Needed for authorization |
| `hosted_dav_objects` (hosted-dav.mjs:63) | Hosted CalDAV/CardDAV objects | `encrypted` body, hosted DAV key, AAD `[owner,kind,name]` (hosted-dav.mjs:75–80) | `name` (resource name), `tag` = **unkeyed SHA-256 of plaintext body** (hosted-dav.mjs:16, :159), size, modified | AAD has no domain-separation string, but the key is dedicated |
| `account_dav` (dav-accounts.mjs:129) | External DAV accounts with passwords | whole `envelope` (label, endpoint, username, password), AAD `['xcenter-dav-v1',owner,id]` (dav-accounts.mjs:150–181) | owner, id | Passwords must be reversible for the server to connect |
| `account_dav_grants` (dav-accounts.mjs:133) | App access to DAV | — | owner, id, client, linkage, read/write | |
| `dav_friend_links` (dav-friend-links.mjs:71) | Friend → contact card link | `{uid, source}`, AAD `['dav-contact-v1',owner,friend,relationship,collection]` (:82–96) | owner, friend, relationship, collection | |

### user-files.sqlite (files key)

| Table | Holds | Encrypted at rest | Plaintext that remains | Notes |
|---|---|---|---|---|
| `user_files` (account-files.mjs:37) | File name and small file content | `envelope` = name and bytes, AAD `['authnjs.file.v1',owner,id,size]` (account-files.mjs:164–184). Writes at :730, :1855, :2144 | id, owner, created, `size` | For chunked uploads the envelope holds only the name, and the content is in `file_transfer_chunks` (:827, :890) |
| `user_folders` (:42) | Folder name and library kind marker | `envelope` via the same `pack`, with size 0 (:727, :2138) | owner, parent (tree shape), created, size | Same AAD domain as files. Ids are random UUIDs, so a swap between tables is unlikely |
| `file_transfers` (file-transfers.mjs:8) | Upload sessions and committed large files | `metadata` = pack envelope | owner, folder, size, received, client | |
| `file_transfer_chunks` (file-transfers.mjs:14) | File content, 512 KiB chunks | each chunk, AAD `['authnjs.file.chunk.v1',owner,binding_id‖id,size,position]` (file-transfers.mjs:36–55) | id, position | |
| `file_content_digests` (file-digests.mjs:5) | SHA-256 of content | `envelope`, AAD `['xcenter.file.sha256.v1',parent,owner,client,id,size]` (file-digests.mjs:36) | id | |
| `imported_lyrics` (music-lyrics.mjs:149) | Parsed lyrics | `envelope`, AAD `['xcenter.lyrics.v1',owner,file,digest]` (:157) | owner, file, `digest` = **plaintext SHA-256 of the music file** (account-files.mjs:415, :1781) | Undoes the encrypted digest above for music files with lyrics |
| `secure_folders` (secure-folders.mjs:12) | PIN/passkey lock and hidden-folder locator | PIN verifier = scrypt(HMAC(files key, pin)); `hidden_key` = HMAC(files key, phrase) (secure-folders.mjs:25–26, :234) | owner, method, credential_id, public_key, counter, failures | **Access control only.** Contents use the same files key as every other file |
| `user_file_shares` (:55) | Shares to friends | — | file, owner, recipient, friendship | |
| `share_upload_grants` (:64) | Share-extension upload tokens | digest only | owner, session, expires | |
| `user_photo_favorites`, `user_music_favorites` (:40–41), `user_library_favorites` (:212), `user_file_folders` (:50), `user_library_imports` (:47) | Membership and favorites | — | ids, `kind` | Structure only |

### app-data.sqlite (app-data key)

| Table | Holds | Encrypted at rest | Plaintext that remains | Notes |
|---|---|---|---|---|
| `app_records` (application-data.mjs:29) | App JSON records (≤64 KB) | `envelope`, AAD `['xcenter.appdata.v1',client,owner,collection,id,revision,public,readers]` (:154, :539) | client, owner, `collection`, `id` (app-chosen), `public_key` = HMAC(key,[client,owner])+id, `readers` (JSON account ids), public, revision, bytes | |
| `app_readers` (:33), `app_data_grants` (:38) | Who may read which records | — | all | Authorization |
| `app_storage` (:34), `app_storage_resets` (:51), `app_file_visibility`, `account_container_preferences` (:36–37), `storage_default_history` | App settings | `secret` = SHA-256 of service token | rest | Not user content |
| `app_files` (application-files.mjs:26) | App file index | — | client, owner, size, created, browseable, content_id | Name and metadata live in `file_transfers.metadata` |
| `file_transfers`, `file_transfer_chunks`, `file_content_digests` | App file content | metadata sealed with AAD `['xcenter.appfile.v1',owner,client,id,size]` (application-files.mjs:108–112). Chunks and digests as in user-files | as above | Same module, different key |
| `app_file_folders` (application-files.mjs:32) | App folder name and grants | `envelope`, AAD `['xcenter.appfolder.v1',owner,client,id]` (:168, :599) | owner, client, parent, browseable | |
| `app_file_folder_links`, `app_file_root_access`, `app_file_favorites` (:37–45) | Structure | — | ids | |
| `app_snapshot_record_versions` (app-snapshots.mjs:36) | Backup copies of records | `envelope` is copied unchanged from app_records (app-snapshots.mjs:130) | same columns as app_records | |
| `app_snapshot_files` (:48) | Backup file refs | `metadata` copied envelope | ids, size, created | Content remains in shared chunks |
| `app_snapshots`, `app_snapshot_hashes`, `app_snapshot_policies`, `app_snapshot_permissions`, `app_snapshot_requests`, `app_snapshot_records` (:17–42) | Snapshot bookkeeping | hash is over ciphertext (:90–99) | counts, selection, times | |
| `tracked_history` (tracked-items.mjs:41) | Tracked item name, location, battery, fields | `payload`, tracking key, AAD `[owner,client,item,revision]` (tracked-items.mjs:51–52, :217–222) | owner, client, item id, revision | |
| `tracked_shares`, `tracked_targets`, `tracked_alerts`, `tracked_poll`, `account_alerts` (:39–46) | Sharing, alert settings | `tracked_poll.ticket` is a digest | friend ids, modes, low-battery threshold | |
| `item_push` (item-push.mjs:13) | Web-push endpoints | `endpoint`, AAD `[id,owner,session]` (item-push.mjs:26–28) | id = SHA-256(endpoint), owner, session | Pushes carry no payload (item-push.mjs:40) |

### mail.sqlite (mail storageKey)

| Table | Holds | Encrypted at rest | Plaintext that remains | Notes |
|---|---|---|---|---|
| `inbox` (mail-store.mjs:41) | Every stored message: inbox, sent, drafts and support | `envelope` = full RFC 822 message, including headers, AAD `['authnjs.mail.v1',id,owner]` (mail-store.mjs:98–107) | owner, received, size | IMAP search decrypts in memory. No index is stored |
| `mail_items` (:30) | IMAP state | — | uid, folder, flags | |
| `mail_folders`, `mail_subscriptions` (:31–32) | User-created folder names | — | `name` | User content |
| `aliases`, `premium_aliases`, `revoked_premium_aliases` (:36–40) | Alias → owner/app | — | alias, owner, client | Needed for routing |
| `inbox_trust` (:35) | Sender badges | — | flags | |
| `support_requests`, `support_replies`, `support_external_deliveries` (:44–48) | Support threads | bodies are stored as `inbox` messages | owner, ids, status, times | |
| `mail_metadata` (:33) | uidvalidity | — | — | |

### apps.sqlite (original registry format)

`clients`, `client_brand`, `app_profiles`, `app_callback_approvals`, `app_*` policy tables and `client_native` (registry.mjs:10–32) hold developer-published app metadata, not end-user content. The user-identifying parts are:
- `app_access_members` (registry.mjs:35): account ids.
- `developer_profiles.name` (:39) and `developer_github_profiles.url` (:38): developers' real names and GitHub URLs.
- `clients.developer`: owner id.

All were plaintext at baseline. The separate `authnjs.sqlite` compatibility registry remains unkeyed. In a new keyed account registry, `registry-labels.mjs` protects names, GitHub URLs and `client_brand.developer_name` with a separate key derived from the profile key. IDs, app metadata and policy data remain visible.

### Other databases

| Table | Holds | Encrypted at rest | Plaintext that remains | Notes |
|---|---|---|---|---|
| `oidc_objects` (oidc-store.mjs:9) | Sessions, grants, codes, tokens and interactions | `payload` with raw identity storageKey, AAD `[model,id]` (oidc-store.mjs:31–37) | model, id, grant_id, uid, `user_code` (device flow), expires, consumed | |
| `records` (store.mjs:12), sample-data and authnjs | Sample/AuthNJS records | `envelope`, version byte 1, AAD `['authnjs.record.v1',owner,source,dataset,id,revision]` (store.mjs:24–33) | owner, source, dataset, id, revision | Different key per file |
| `grants` (store.mjs:17) | Cross-app grants | — | all | |
| `friend_records` (friend-records.mjs:10) | Friend shares of records | — | owner, recipient, friendship, source, record id | Record bodies stay encrypted in `records` |
| `protected_*` ×7 (protected-vault.mjs:42–55), `protected_stages`, `protected_stage_objects` (staged-rotation.mjs:7–12) | Client-encrypted vault | `envelope` and `recovery` are client ciphertext; the server holds no key | owner, namespace, id, revision, signer public keys, session, nonces | Sandbox pilot only |

## Non-SQLite storage

- **File content:** stored inside SQLite, never as files on disk. Small files are in `user_files.envelope`. Chunked files are in `file_transfer_chunks`. The same applies to app files in app-data.sqlite. No blob directory exists in this code.
- **Thumbnails and previews:** generated on request from decrypted content (library-thumbnail, photo-rendition, media-rendition). No cache table exists. HEIC, video and audio processing writes the decrypted original to a `mkdtemp` directory with mode 0600. The directory is removed in `finally` (photo-rendition.mjs:27/33, media-rendition.mjs:31/70, audio-metadata.mjs:59/181). A crash can leave plaintext in tmp. The process tmp mount is described as private in a code comment, which is unverified.
- **Mail:** the SMTP inbound and the IMAP/SMTP submission processes open `mail.sqlite` directly. No spool files or persisted search index were found. Outbound queueing does not persist.
- **Backups:** `backup.mjs` uses SQLite online backup into a new directory with mode 0700 and umask 077. It copies the databases as they are, so encrypted columns stay encrypted and plaintext columns stay plaintext. Snapshots keep deleted-row history for as long as they are retained. `stage-account-metadata.mjs` writes a migrated copy. The doc says to treat it as sensitive.
- **Key material:** see Keys. The keys are not stored in any database.

## Gaps

These are user content and identifying data that remain plaintext, highest priority first. **[keep]** means the server needs the value for routing, lookup or authorization in the current design; it could still be replaced by a keyed blind index plus an encrypted copy. **[encrypt]** means nothing in the code needs it in plaintext.

1. **Secure folders are not cryptographically separate.** [encrypt] Their contents use the same files key as all other files (secure-folders.mjs:10–26, account-files.mjs:96). A database copy together with the config exposes locked and hidden folders. The PIN only gates access through the API. This is the most visible mismatch with what users expect, and the strongest ADP candidate.
2. **Email addresses.** [keep, blind-index possible] These columns are plaintext: `verified_emails.address` (accounts.mjs:127), `account_email_addresses`, `inbound_verifications`, `inbound_verification_results` (inbound-verification.mjs:16–18), `email_verifications.address` (email-verification.mjs:40), `email_signins.address` and `email_signin_preferences.address` (email-signin.mjs:16–21). They are looked up by exact address. An HMAC index plus a sealed value would work.
3. **Legacy plaintext rows.** [encrypt] These remain until rewritten (rows written before the encryption code shipped):
   - profiles without the `profile-v1:` prefix (accounts.mjs:190);
   - passkey labels, device labels and activity subject/detail (account-metadata.mjs:18).

   The doc says no production rows have been rewritten. How many exist is unverified.
4. **Unkeyed content hashes.**
   - `imported_lyrics.digest` (music-lyrics.mjs:149) is the plain SHA-256 of a user's music file.
   - `hosted_dav_objects.tag` (hosted-dav.mjs:16, :159) is the plain SHA-256 of each calendar event or contact.

   Both allow someone to confirm a guessed file or event. [encrypt] Use an HMAC, or a random ETag.
5. **Social and sharing graph.** [keep] These tables are plaintext and needed for authorization: `friendships`, `friend_requests`, `user_file_shares`, `tracked_shares`, `dav_friend_links` (owner, friend), `friend_records`, `app_readers`, `app_records.readers`, `app_access_members`.
6. **App usage graph.** [keep, partly] Plaintext: `connected_apps` (excluding newly encrypted app labels), `app_link_grants`, `app_disconnects`, `app_data_grants`, `account_dav_grants`, `mailbox_aliases.client`, `aliases.client`. The label duplicates registry data and is now sealed on new writes.
7. **Usernames and username history.** [keep] Plaintext: `identity_profiles.username`, `signup_usernames`, `retired_usernames`, `mailbox_aliases.local` and mail aliases. These are needed for login and routing. `username_change_requests.previous/proposed` (accounts.mjs:139) links old and new identities until the request is deleted.
8. **User-entered labels that are still plaintext.** [encrypt]
   - Historical `mail_credentials.label` rows pending verified staging. New credential labels are sealed.
   - `mail_folders.name` and `mail_subscriptions.name` (mail-store.mjs:31–32)
   - `hosted_dav_objects.name`: usually a UID, but clients may choose meaningful names (unverified)
   - `app_records.collection` and `id`: chosen by the app and may hold user data (unverified)
9. **Developer identity.** [sealed in new keyed registries and rehearsed copies only] `developer_profiles.name` and `developer_github_profiles.url` (registry.mjs:38–39).
10. **Admin audit and activity metadata.** [keep] Plaintext: `account_admin_events` (actor, target, action) and `account_activity.kind/created`.
11. **Traffic metadata everywhere.** [keep under server encryption] Owner ids, sizes, timestamps, revision counters, folder tree shape (`user_folders.parent`), mail folder and flags, received time.
12. **Config-dependent plaintext.** As of 21 December, the profile, account labels and activity writers require a configured 32-byte key. Legacy rows remain readable pending staging. Audit configuration and historical records before migration.
13. **Key hygiene, not plaintext.** Several keys are used both raw and for HMAC (see Keys). Envelopes have no key id. Server keys cannot be rotated without a full rewrite.

## ADP implications

With ADP, clients would hold the data keys and the server would store only ciphertext. The sandbox `protected-vault` pilot already has this shape: the server stores client envelopes, device signers and a recovery-sealed root.

| Data class | Can move to client-side keys? | What breaks or needs care |
|---|---|---|
| User files, folders and names (user-files.sqlite) | Yes. Highest value | Server-side features that read content stop working: thumbnails and previews, photo/video renditions, audio metadata and artwork, office/vector/model previews, archive import/export, lyrics parsing, text editing and SHA-256 digests. Each has to move to clients or be dropped for ADP accounts. Friend sharing needs per-file keys wrapped to the recipient's public key. Quota relies on plaintext `size`, which is acceptable |
| Secure folders | Yes, and they should be first | A per-folder key wrapped by the PIN or passkey (for example a PRF extension) would give real separation. Forgetting the PIN without a recovery key would then lose the data |
| App records and app files | Yes, for apps that opt in | This is the existing `canProtectAppData` / protected-vault path. Server features that need plaintext: public records (`public=1`), cross-app reads (`app_data_grants`), multi-reader records, server browse/export (application-data.mjs:121–147) and snapshots/restore. Restore re-encrypts on the server (application-data.mjs:84–97) |
| App backups (snapshots) | Yes | Snapshots already copy envelopes unchanged, so they would hold client ciphertext as is. Restore must stop decrypting on the server |
| Tracked items | Partly | Location and fields could be client-encrypted. Low-battery and leave-area alerts are evaluated by the server from decrypted data. Those would need clients to evaluate them or report explicit flags. Push is already payload-free |
| Push endpoints | No | The server must send to them |
| Mail bodies | Partly | Inbound SMTP needs the server to see the message to accept and scan it. It could seal to a user public key on arrival (incoming mail only). IMAP/SMTP clients, IMAP SEARCH, support replies, local sign-in mail (accounts.mjs `receiveLocalSignIn`) and security notices all need the server to read or write plaintext. Standard IMAP clients cannot decrypt, so ADP accounts would need a dedicated client |
| Hosted calendar/contacts | Partly | Standard CalDAV/CardDAV clients need the server to serve plaintext. Client-side encryption only works with the first-party app. Delegated DAV for apps and friend contact links need server reads |
| External DAV credentials | Only if the server stops syncing | The server uses these passwords to connect to external servers |
| Identity profile (name, birthday, photo) | Only partly | OIDC claims (name, age range, picture) are released to apps by the server at consent. They would need the server key or a client-signed claim flow. Public profile fields need server reads |
| Email addresses, usernames, aliases | No | Needed for login, routing, verification and uniqueness. A blind index is the best available option |
| Passkey and device labels, activity | Yes | Display-only, but the server writes activity events (notifyAppChange in account-web.mjs). That would need sealing to a client public key |
| OIDC objects | No | Server protocol state |
| Social graph, grants, sharing | No | Needed for authorization. Metadata stays visible |
| Registry and developer data | No | Public app metadata |

Recovery implications:
- Today every class can be recovered by the operator with the config keys. Under ADP, losing every device and the recovery code means permanent loss.
- Account deletion and admin tooling keep working because they delete rows. Admin search and support can no longer see content.
- The pilot's model fits here: a recovery-code-sealed root, device signers and read-only recovery. Its limits are stated in the doc: 2,048 objects/2 MiB per pilot rotation, 65,536 objects/256 MiB staged. These are far below file storage needs, so files need a separate key hierarchy that wraps per-file keys instead of re-encrypting content on rotation.
- Server-side key rotation for the classes that stay server-encrypted still needs key ids in envelopes (gap 13).

## Follow-up audit on 25 December 2026

The tables above describe the original snapshot. New audio imports use a separate HKDF-derived HMAC lookup bound to owner, file and audio digest. Legacy digests remain readable until the next import. New hosted DAV ETags are random. These changes supersede finding 4 for new writes.

Custom mail folders now have a dual reader. A keyed per-owner folder token replaces the name in folders, subscriptions and message membership, with a separate authenticated label in `mail_folder_labels`. System mailbox names and flags remain routable. Existing services need the staged rollout in [the protection guide](../ADVANCED_DATA_PROTECTION.md#mail-folder-rollout). This addresses part of finding 8.

The production identity and mail configurations were verified as separate from the state mount, mounted read-only and using distinct storage keys. On an isolated, network-disabled copy of a verified appliance backup, account metadata staging found legacy passkey, device, connected-app, Internet Account and activity rows. The migration reopened and checked their replacements. Repeating on the staged copy required zero rewrites. Both copies passed SQLite integrity and foreign-key checks. The original snapshot digest was unchanged and temporary outputs were discarded. Live records were not rewritten. Container inspection found a writable root and no dedicated memory-backed temporary directory. Review transient file handling before deployment.

## 26 December · Native review handoffs

The native browser target is either absent for a device review or an exact account or app approval path. New review tickets store the code or path inside an account-metadata envelope. New browser sessions bind the optional target to the session digest, the browser cookie digest and a separate purpose. The reader accepts valid unexpired legacy values. The one-minute ticket and five-minute review session still require a live account session. On a rollback to code predating these envelopes, restart an in-flight handoff. No long-lived login or device key is changed. Tests cover code and path storage, cross-ticket substitution, one-time use, legacy entries, revocation and callback binding.

## Limits of the initial review

- Third-party model-specific claim contents beyond the reviewed authorization adapter and device flow.
- The first review excluded access logs and temporary files. See [Transient content](#26-december--transient-content) for the later proxy and API checks.
- The `*.test.mjs` files and the `fixtures/` directory were skipped as instructed.

## 26 December · Authorization lookups

Reviewed the installed opaque token format, the adapter, device approvals and grant joins. The original table above describes pre-migration databases. New stores and staged replacements protect identifiers used for token, interaction and session lookups, secondary UIDs and pairing codes via a model- and field-specific keyed index. Public client IDs and internal grant references remain direct. Expiry and consumption timestamps remain visible. Tests cover compatibility, incorrect keys, corrupted indexes, replay rejection, revocation and failure before promotion. On a network-isolated copy of a verified appliance snapshot the staging tool reopened and compared every row and passed SQLite integrity and foreign-key checks. The snapshot digest was unchanged. No live authorization data was rewritten.

## 26 December · Transient content

The HTTP redirect and TLS proxy now suppress access logs. Both avoid persistent request and response spool files under the [appliance configuration](../operations/XCENTER_ID_PRODUCTION.md#private-proxy-traffic). Checked the current API error sites in the account service and mail listeners. They use event names and failure classes or codes rather than raw request bodies. This does not cover every library, historic log, upstream provider or machine-level crash dump.

Photo, audio and video tools still require transient decrypted input files in private temporary directories. The staged API has a read-only root, a 512 MiB private scratch tmpfs, no container swap and cleanup after conversions. Keep these controls for cutover. The older live instance does not inherit the stage configuration. Do not describe the whole host as swap-free or default server-side encryption as end-to-end protection.

## 26 December · Hosted calendar and address book filenames

For new stores and explicitly staged copies, `hosted_dav_objects.name` carries a per-owner, per-kind HMAC. The separate sealed resource label preserves the client path. Indexed reads, tags, ordering and existing sync journals survive. Existing hosts retain their old schema until both active and rollback software support the new format. A two-pass read-only snapshot rehearsal checked the operator path and original digest. Populated-row coverage came from 257 synthetic resources, including replay, wrong-key rejection and modified labels after a cache hit. Neither this rehearsal nor the additional-device pilot enabled production ADP.

New `hosted_dav_preferences` documents seal display names, descriptions, colors, display order and language under a separate authenticated binding for the account and kind. The two collection preferences remain server-readable. Discovery IDs are owner-bound keyed values.

## 26 December · Account email directory

The seven address-bearing tables above describe the legacy layout. Fresh stores with mail storage configured, or offline copies staged with `--seal-email-addresses`, use one indexed token per normalized address plus one authenticated display value per owner and address. The mail storage root derives separate keys for these roles. See [field coverage and rollout](../ADVANCED_DATA_PROTECTION.md#verification-and-email-sign-in-addresses). The on-host 03:22 UTC backup passed two isolated conversion passes, integrity and foreign-key checks, including validation of all 28 write and cleanup guards. The second pass reported no changes and the source digest was unchanged. No live conversion was performed. Synthetic tests covered sender authentication, cross-account transfers, both sign-in methods, failed sends, plaintext rejection, moved labels and incorrect keys.

## 28 December · App-selected identifiers and snapshot filters

Addressed gap 8 for new app record stores and isolated copies. [Record protection and operating limits](../ADVANCED_DATA_PROTECTION.md#app-record-names-and-backup-selections) describes covered and visible metadata. Provenance for verification is AUTHN-178 / 348, Node 24.22.3 on Apple Silicon and a restricted appliance container. Four name protection tests and eleven existing app data and pagination tests passed. They covered owner and application substitution, incorrect keys, label and payload tampering, pagination over unavailable owners, public and recipient addresses, selection binding, legacy operation, incremental deduplication and reopening an independently staged file.

Rehearsed the copy on the 27 December 10:51 UTC appliance backup from `da95531`. The process had no network, a read-only root, two read-only SQLite inputs, a separately mounted protected configuration and private temporary memory. All 78 live records matched after reopen. Both original file checksums matched the receipt before and after the rehearsal. That snapshot had no backup versions or recipient rows. Those paths were exercised on synthetic data only. The temporary filesystem disappeared with the process. The live database was never switched. Device-held key custody and independent review remain open.

## 29 December · Username request details

Finding 7 is narrower on new and separately staged stores. The proposed and previous names in a pending request are [encrypted together](../ADVANCED_DATA_PROTECTION.md#pending-username-changes). Login and retired-handle indexes remain readable. Expiry and confirmation fields participate in authentication. Synthetic staged copies and tamper tests are recorded in the [queue report](queue-2026-12-29.md). The live database has not been converted.

## 29 December · Old music matches

Finding 4 now has a [copy-only upgrade](../ADVANCED_DATA_PROTECTION.md#older-audio-lookups-on-a-separate-copy) for historical imported lyrics. The existing per-file keyed lookup preserves recognition inside the same account. Authorized file metadata, audio bytes and lyric content stay unchanged. No production rows were inspected or changed for this task.

## 29 December · Historical DAV validators

The [optional offline upgrade](../ADVANCED_DATA_PROTECTION.md#preserve-older-calendar-and-contact-revisions) covers the other part of finding 4. A legacy content-derived ETag is sealed in the unpublished copy and reappears unchanged on the wire. Random ETags are kept. Checks included a second staging run, swapped entries, conditional edits and the sync journal. No live conversion ran.
