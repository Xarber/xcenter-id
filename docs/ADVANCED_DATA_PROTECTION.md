# Advanced Data Protection design and pilot

Advanced Data Protection would be an optional account setting. It would separate signing in to the account from unlocking its protected data. The service currently encrypts file content and record payloads at rest with server-held keys. That protects an offline copy of the databases and allows authorized server-side reads. The proposal changes who can decrypt protected content.

## Trusted device and recovery

1. An enrolled X-Center ID client generates the account's protection keys locally. Each enrolled device gets its own signing and key-agreement keys. Keep private device material in the platform's protected key store and use hardware-backed keys where supported.
2. Store encrypted objects and keys wrapped to individual enrolled devices on the server. Authenticate key envelopes against the device, account, object namespace and key version. Keep read and signing roles separate. An X-Center login or a synced passkey alone cannot enroll a decryption key.
3. On a new device, show a pairing request to a trusted device. After local authentication and explicit approval, the trusted device verifies the pairing challenge and wraps the required account keys to the new device's public key. Decryption keys sync automatically once that approval completes. Show recent enrollments and allow device revocation. Revocation prevents future key delivery and triggers rotation for future content.
4. Before enabling protection, generate a high-entropy recovery key on the trusted client. Require the user to save and verify it. Use it to wrap a recovery copy locally and upload only the encrypted envelope. A user who can sign in but has lost all trusted devices must provide that recovery key to unlock protected content. Without either, the data is unrecoverable. Account or email recovery can restore sign-in separately.

## Temporary web access

Keep web access disabled by default. Use a browser-generated ephemeral key pair and bind the approval request to the issuer origin, signed-in account, requesting browser, requested collections and expiration. A signed push message or app notification opens the trusted-device review. The notification contains an opaque request reference. The trusted client confirms details after local authentication and wraps only the keys for the approved collections to that browser.

The browser decrypts in memory for a fixed, short window. Use a dedicated origin with a tightly restricted script policy, exclude persistent browser caches and third-party scripts, and lock on logout, expiry or device revocation. The account root key stays off the web. Browser sessions can copy data they have already decrypted. Expiration stops further access through the service, and cannot recall plaintext. A compromised web deployment could read plaintext during an approved session, so the trusted client should describe what is being granted and the web runtime needs independent review.

Apple supports trusted-device approval for temporary iCloud.com access and transfers individual service keys in a session-bound form. X-Center's browser-local design would aim to keep eligible plaintext out of its server during an approved session. [Apple Platform Security](https://support.apple.com/en-om/guide/security/sec973254c5f/web)

## Third-party apps and compatibility

Third-party apps never receive account keys. Apps with approved access can continue to use server-managed, account-scoped storage through the existing API. End-to-end protected collections require a different interface:

- For writes, encrypt to an authorized account collection public key or use a trusted local broker that writes on behalf of the app.
- For reads, the broker decrypts and returns only the selected data explicitly granted to the app. If the recipient app must see plaintext, it can retain that plaintext. Long-running unattended backend reads require server-readable storage or an explicitly delegated recipient key. They cannot run under strict trusted-device-only access.
- Enforce per-app data and collection grants on the broker as well as the server. An opted-in account must explicitly decide whether an existing app continues in standard storage or moves to compatible protected storage. No automatic plaintext fallback.
- Public profile fields, public records and conventional external SMTP need separate treatment. Encrypt their private at-rest representation where compatible, and clearly identify intentionally public data, routing/index metadata, and data needed by server-operated services. To offer strictly protected mail content, use a distinct client-encrypted mailbox or interoperable sender encryption. A regular SMTP recipient cannot promise end-to-end secrecy for incoming cleartext mail.
- Existing plaintext file hashes reveal equality and can confirm guesses. For protected collections, keep plaintext hashes inside encrypted file metadata and use opaque identifiers or ciphertext digests for server verification. Snapshots copy authenticated ciphertext and retain the corresponding wrapped content keys.

## Implementation sequence

1. Inventory every sensitive data class and key. Add versioned envelope encryption for account-scoped data with per-account data keys and a separate wrapping key from an authorized key store. Keep server-managed keys isolated from database backups. Exercise rotation, schema migration and restore before switching defaults.
2. Pilot trusted devices and recovery with private files and app-backup snapshots. Enrollment, lost-device recovery, interrupted migration, key revocation and rollback need physical-device tests. Make the trust decision and migration state tamper-evident. Retain readable legacy content until the client verifies the migration and recovery path. Protection against the operator begins only after old server-readable copies and applicable backups are retired.
3. Add scoped web approval once the native trust path and independent security review pass. Expand to app records with a documented opt-in compatibility policy, account by account.

The isolated pilot implements parts of this design. Production accounts have no ADP mode. Key custody and verified recovery precede any live migration.

## Developer compatibility declaration

The developer can declare support under their app's storage settings. This defaults to off and is available to owners of active secure registrations after confirmation. Changing the declaration does not migrate anything or grant access. The production SDK has no ADP read or write API. The provider's eligibility check requires the live declaration and an active app link for the account. The future migration endpoint must use that check at commit time, recheck the account's own approval, and stop if an app withdraws compatibility. Existing protected ciphertext must remain recoverable by its owner if an app withdraws support.

### First implementation boundary

Use a separate private vault in the pilot. Sign-in and OAuth continue through the existing issuer. A trusted client generates a random account vault key and device signing/agreement key pairs. Store the device private keys in the native protected store. A device transition signs the issuer, account, previous trust-state digest, new device public keys, purpose, nonce and expiry. The server verifies the signature from a currently enrolled device and atomically advances the trust state. The recipient verifies the signed transition before unwrapping keys. Use standard, independently reviewed cryptographic libraries for key agreement, authenticated key wrapping and signed manifests.

Start with a client-encrypted recovery envelope and a synthetic round trip. The server should validate the package structure, scope and proof. It should never receive raw device keys, vault keys or the recovery phrase. Validate key rotation and client trust-state rollback detection before enabling production accounts. Add protected app records behind the live compatibility and account-consent checks. Preserve the standard container until the newly protected copy has been read back and verified under the user's recovery policy.

## Sandbox pilot

The sandbox API stores an opaque AES-GCM recovery envelope and authenticated encrypted records in a separate SQLite database. The client generates the root key, derives a separate key for each collection using HKDF, and uses P-256 agreement and signed approvals for handoff. The server binds a request to the account session, exact public key, purpose, scope and five-minute expiry. A pending approval is claimed once. Only enrollment can transfer a vault root. Temporary browser requests are limited to the named collection key. A new signer is enrolled only after supplying proof that it holds the private key named by the approving device. The proof path uses synthetic fixtures.

Pilot routes under /account/protected-vault are available only when AUTHNJS_SANDBOX and AUTHNJS_PROTECTED_VAULT_PILOT both equal 1. Production user accounts and standard containers cannot enroll or migrate through this pilot. The user and developer approval to protect app data must both be in place before a production migration contract is added. Sandbox account deletion removes its encrypted vault and requests.

The pilot gives direct testing of the cryptographic and API boundaries. An account-manager interface with device-safe native key persistence, a verified recovery ceremony for reinstall and lost devices, revocation and key rotation, web session lock and approval notifications, and the SDK broker and verified migration workflow are still required before production opt-in.

The pilot supports signed device revocation. Another enrolled device confirms with a short-lived challenge, and the server removes outstanding requests tied to the revoked signer. This stops new approvals and protected writes by that signer. Key rotation and re-encryption are still required to deny access to new versions after a revoked device has retained a key. The sandbox is paused and no ADP mode is active in production.

Pilot object responses include a SHA-256 fingerprint of the stored encrypted envelope. Plaintext fingerprints remain inside client-controlled protected data.

## Trusted client pilot

`packages/protected-storage/client.mjs` wraps Web Crypto operations for isolated tests. Call `prepareVault(issuer, confirmRecovery)` in a trusted context. Have the user save the generated recovery key and independently enter it in the confirmation callback. Upload only `registration` once the client successfully unwraps the recovery envelope. Keep `local` on that device, with its nonextractable signing and storage keys. Do not send it to the API or another app. Recovery restores read access. Replacing all writers is a separate, explicitly confirmed recovery operation for new pilot vaults.

`protectedCollection(local, clientId)` derives one namespace key. Pass a stable opaque object ID and the next revision to write. Check the latest known revision when reading to detect rollback. Each envelope binds issuer, vault, collection, ID and revision. Writes remain subject to the live app declaration, account link, registered signer, quota and sequential revision checks. Do not delete the original during migration. Verify a separate recovered read before retiring any source data.

`temporaryReader` requires an independently trusted approver public key, the expected vault, issuer and namespace. Use its target in a web request. Confirm the request on the trusted device before invoking approve. Pass the original request ID and signed claim to accept. The reader keeps the scoped key in memory, checks expiry before and after decrypting, and must be closed on logout or revocation. Already copied plaintext cannot be recalled.

Trusted managers pair with newDevice and approveDevice in client.mjs. Compare the entire fingerprint on both screens before approval. The recipient checks the trusted signer, expiry and signed handoff, then consumes the handoff once. recoveryReader unwraps a read-only collection from an independently saved recovery key and must be closed after use.

device-store.mjs stores nonextractable WebCrypto keys and a wrapped root in IndexedDB by issuer, account and vault. It verifies key functionality on reopen, refuses duplicate enrollment and supports forgetting the device locally. Server revocation remains a separate operation. Use only in an isolated trusted manager. Never import it into temporary web sessions. Chrome exercised reopening storage, cross-account isolation and removal with synthetic data. This does not establish hardware-backed protection or native key persistence.

This library has no production enrollment UI or native keystore adapter yet. Nonextractable keys do not defend against malicious scripts executing in the same context. The API still sees routing metadata, revisions, sizes and access patterns. Server encryption of file and app payloads, mail, hosted DAV and tracked payloads is distinct from full database encryption. Account and authorization indexes, relationships, and tracking alert settings still require a storage and migration review. No production data was migrated.

## Copy and restore rehearsal

Use migration.mjs in an isolated manager with an immutable Blob, a fresh random UUID per snapshot, a trusted collection writer and an independent recovery reader for the same scope. The transport must reject failed requests and return null only for missing records. The copy retries with the same UUID, checks each recovered block byte for byte and publishes the encrypted length and ordered digest last. Each object must remain at revision one. Retain the source and UUID. An interrupted copy can consume quota and requires the same source to resume. No source deletion or automatic production migration runs.

Restores require a bounded temporary destination whose write copies bytes before resolving. Only commit makes the result visible. On error abort discards staged output. Recovery tests use an in-memory service, not a production account. Rotation after revocation, durable migration tracking and physical key-store validation remain open.

## Server encryption coverage

The account service requires the existing 32-byte profile key at startup. The private identity configuration must supply exactly 64 hexadecimal characters. The account manager, mail process, username maintenance tool and migration tool use the same validated format. Keep the existing key when upgrading. An installation missing it must recover the correct configuration before opening account storage. Generating a different key will make old ciphertext unreadable.

The account service encrypts profile payloads in the existing profile-v1 format. account-metadata.mjs derives a separate key for new passkey, session, connected-app and Internet Account labels and for activity subjects and details. Encryption binds labels to their kind, owner and identifier, and activity to owner, event kind and time. Old plaintext stays readable. Encrypted label overhead counts toward stored bytes. An older reader may display unreadable labels or omit event detail. Keep a compatible reader when rolling back.

This protects payloads against a database copy without the server key. It does not conceal event type, time, identity indexes, account names, addresses, authorization relationships, credential identifiers, storage sizes or all other database columns. It does not protect against a running compromised server. No existing production rows have been rewritten.

### Rehearsing a server metadata migration

On a protected offline host, point AUTHNJS_OIDC_CONFIG at the existing private configuration. Run `node services/api/stage-account-metadata.mjs /path/to/offline-snapshot.sqlite /new/private/directory`. This requires Node 24, an encrypted reference profile, an isolated database snapshot and a trusted parent directory. The tool opens the input read-only, checks the configured key against the profile and creates a separate copy. It rewrites legacy profiles, passkey labels, session labels, connected-app labels, Internet Account labels and activity on the separate copy. It validates existing envelopes and checks round trips for each rewritten value. Only a successful integrity check gives the staged copy the accounts.sqlite name. A failed operation may leave a private .unverified.sqlite containing plaintext. Quarantine that output and never deploy it. A repeat exercise on a migrated copy should report zero changes.

Treat the entire output as sensitive including any partial result on failure. Never deploy a failed or stale copy. This command does not switch the live database. Before any production migration, preserve a verified restore point, quiesce writes, verify the fresh copy and rehearse rollback with the compatible reader. Do not copy test fixtures into production.

### Replacing a compromised key in the pilot

An installed trusted manager can run `rotateVault` in packages/protected-storage/rotation.mjs with a confirmed recovery-key callback, the bound local store and an authenticated POST transport for the pilot routes. This is separate from revoking a device. All other devices must pair again. Keep the existing key until the active vault ID is confirmed, including when a response is lost. Preserve the prior recovery code for earlier offline backups.

The manager reopens the replacement binding and decrypts, reseals and checks each record locally. Only ciphertext crosses the network. A signature from the current device binds the issuer, both vault and signing identities, recovery envelope and every replacement in canonical order. The server requires recent account confirmation and rejects missing objects, changed revisions or withdrawn app permissions. A single SQLite transaction replaces the objects and clears pending grants, revocations and old signers. A competing write aborts the replacement. Never use an ordinary shared browser origin for this operation.

This pilot handles up to 2,048 objects and 2 MiB of accounted vault space. For larger vaults use the staged path below. It cannot revoke plaintext or earlier ciphertext already copied by a device. Legacy vaults without a recovery signer retain read-only recovery until a trusted device rotates them. The pilot has no production enrollment or automatic activation.

Use `protectedTransport(issuer).collection(namespace)` as the transport for copySnapshot and restoreSnapshot inside the isolated pilot manager. It refuses redirects, sends only the signed envelope fields and returns null only for an explicit object miss. A failed or unavailable vault endpoint is an error. The caller must pin the trusted issuer, bind the active account and supply the correct session. Never use a user-supplied issuer or attach credentials in URLs. A loopback HTTP test using synthetic sessions copied 112,000 random bytes, rotated the vault and restored them byte for byte. This test does not exercise production login, a physical keystore or TLS.

### Staged rotation in the isolated manager

For larger pilot vaults call `rotateVaultInPages` from packages/protected-storage/rotation.mjs with the same account, local binding, store and recovery confirmation. Supply `protectedTransport(issuer).rotation` as send. Optional signal cancellation applies between requests and onProgress reports staged and total objects. Only the commit response or a subsequent active ID check confirms promotion. Preserve both bindings after an ambiguous result.

The service stores one temporary encrypted copy per owner, limited to 65,536 objects and 256 MiB of accounted source storage. The temporary copy needs additional free disk. A signed start freezes identifiers and revisions. Each eight-object page binds the vault, replacement, stage, offset, session and signer. Each record is decrypted and checked on the client before upload. The server rechecks current revisions, permissions, count and signer before replacing the entire vault in one transaction. Each request requires recent confirmation. Staging expires after 30 minutes and is cleaned on another staged operation, account deletion or successful rotation. Interrupted clients can start again from the active binding. A failed stage cannot update the active objects.

This protects against partial writes, concurrent revisions, stale device access and replayed pages in the pilot. It does not provide an independent audit of a compromised issuer, prevent resource exhaustion across many accounts, or establish production readiness. No live vault was changed.

### Lost-device write recovery in the isolated manager

New registrations and rotations include an independent public recovery signer and its encrypted private key. The high-entropy recovery code unlocks the root and this signer locally using separate authenticated contexts. Never send the code, decrypted root or signing key. An older vault lacking this authority still works with recoveryReader. Read-only recovery never changes enrolled devices.

Only after independent account confirmation, call `recoverWriter({issuer,account,info,code,store,send:transport.recovery,confirmReplacement})` with freshly loaded vault information. Explain that **all previous devices lose write access**. The callback must return true. A five-minute request binds the session, vault, issuer and new signer. Both recovery and replacement keys sign the exact challenge. The manager stores and reopens its binding and checks decryption before submitting the proof. The transaction removes all other writers, pending grants and unfinished rotations. This action preserves data and its encryption key. Rotate promptly to protect new writes from anyone who still has an old key. Recovery does not revoke earlier copies.

After a disconnect, retain the local binding. Reload info and check the same vault ID and the signer list from `transport.devices()`. If the new signer is already the sole device, reopen the saved binding directly. If the commit did not reach the server and the original vault is unchanged, retry with `resume:true` and explicit confirmation. Stop on a changed vault or unexpected signers. Do not silently overwrite an existing local key. A synthetic loopback test covers both an interrupted submission and a lost acknowledgment. Native key custody and production enrollment remain unverified.

### Recovery verification in the migration pilot

`migrateSnapshots` checks source IDs before starting, copies each snapshot and restores it using a separate recovery reader. The destination compares each restored chunk and total length to the original Blob. The caller receives a checkpoint only after that comparison succeeds. Cancellation or recovery failure leaves the original intact and does not advance that snapshot. This is a staging safeguard. No production key enrollment, data movement or deletion occurs automatically.

### Account-bound manager and temporary access

The isolated manager in `packages/protected-storage/manager.mjs` uses the pilot routes. Its caller owns the signed-in session and the independent identity confirmation. Use `await protectedTransport(issuer).bind()` after sign-in. Binding partitions device storage by issuer, opaque account ID and vault ID. It sends the account ID on subsequent requests to detect account changes. The server still authorizes each operation from the authenticated session. A different signed-in account must start with a new binding.

1. For a first installation call `beginEnrollment(remote, store, confirmRecovery)`. The callback must ask for the recovery key again. A successful unwrap and a local store reopen precede registration. Call `finish()` to register. If the server reply is lost, the manager compares the returned vault and authority envelopes and the registered signer. It never replaces an existing vault on a retry.
2. On restart use `openManager(remote, store)`. Ordinary data operations run through `manager.collection(namespace).read(id, minimumRevision)` and `.write(id, revision, bytes)`. The manager checks its own trust, and the API checks namespace permission. A reader must track minimum revisions independently to detect replay.
3. On another trusted installation use `pairDevice(remote, store, independentlyPinnedSigner)`. Compare its fingerprint with the request on the original device, including the requested mode and scope. Only after explicit user approval pass the confirmed fingerprint to `manager.approve(id, fingerprint)`. The recipient's `finish()` fetches the signed envelope, verifies and reopens its local keys, then claims writer status. Retry a transient save error while the request is valid. Revocation between those steps prevents activation. A saved but unregistered key cannot write.
4. For read-only temporary access call `requestBrowserRead(remote, namespace, independentlyPinnedSigner)` and follow the same explicit comparison and approval. The caller must close the reader on sign-out, lock or teardown. No persistent writer is created. The browser only gets the scoped key, and the manager rejects reads after expiry or signer removal. Revocation cannot make an earlier plaintext copy unreadable.
5. The remaining trusted device can use `manager.revoke(targetSigner, confirm)`. Rotate keys to protect future revisions. Use the independent recovery procedure above when no trusted writer survives.

The manager and store are internal trusted code. Do not mount them in a regular web account session or expose them through an app SDK. The browser restart exercise uses disposable data and a loopback adapter. It does not establish hardware-backed storage, app attestation, operator-independent trust history or an independently reviewed production recovery flow. The sandbox stays disabled.

Run `node services/api/scripts/check-trusted-restart.mjs` with an existing Chrome installation to verify non-extractable device keys across two processes and a separate temporary session.

## Installed manager operations in the isolated pilot

A trusted host binds the issuer and signed-in owner before calling any operation below. These are internal manager methods. Never expose a manager, the device store, an app credential, or a recovery key to third-party content. Keep the existing sandbox flag off in production.

- `manager.migrate({namespace, code, sources, checkpoint, signal})` copies opaque UUID/Blob pairs, reopens each copy with the user's recovery key and compares every byte with the original before recording progress. Preserve the source. A retry rechecks earlier copies.
- `manager.restore({namespace, id, destination, maxBytes, signal})` writes to an unpublished temporary destination. Its write method must consume or copy each block before returning. Commit happens only after size, contents, device and session checks. Abort must discard every staged byte.
- `manager.rotate({confirmRecovery, signal, onProgress})` returns the reopened manager. The old manager closes after activation. In an ambiguous outcome, reopen the current vault before retrying. Never discard the prior device store on a network failure.
- `recoverManager(remote, store, {code, confirmReplacement, resume})` replaces **all** previous signers after account confirmation and explicit user consent. With `resume: true`, re-enter the recovery key and confirm replacement again. A lost final receipt can be reconciled only if the saved binding decrypts under that key and is the sole active signer.
- `manager.authorizeApp({token, client, collection, mode, confirm})` accepts a live user app token from the trusted host. The server requires the same account, current app grant with `app_data`, eligibility for protected storage and recent independent account confirmation. Confirm the actual app, collection, access and expiry in trusted UI. Only hand out the resulting read port or, for explicit `write` consent, read/write port. Calls use `read(key, minimumRevision)` and `write(key, revision, Uint8Array)`. Close on disconnect. The agent must authenticate the caller on its isolated channel, never by trusting a client ID sent by page content.

Each lease lasts at most five minutes. A one-use device signature binds a random challenge to the issuer, vault, app, collection digest, mode, signer and deadline. The server binds the lease to the owner session and checks the app token on **every** call. Another session, app or collection cannot reuse it. Unlink removes the app's protected copies, requests and leases and invalidates staged rotation. The server sees routing identifiers and deterministic collection and record digests. These digests are routing indexes, **not** confidential names. No ordinary token or lease can recover the root key. Never send the `X-XID-App-Access` header to a different origin or log it.

The isolated IndexedDB store now keeps per-device revision high-water marks. A single transaction rejects disappearance or a lower observed revision after a verified read or accepted write. Forgetting the binding erases this index. This cannot prove freshness on a new device or after the store is cleared. A writer or temporary reader checks for revocation again before releasing fetched plaintext. Revocation cannot retract bytes already delivered.

Regression coverage lives in `services/api/protected-manager.test.mjs` and `services/api/scripts/check-trusted-restart.mjs`. These tests use synthetic sessions and an isolated browser. Installed native custody, independent review, a trusted consent surface and safe production migration remain prerequisites to production enablement.

## Mail folder rollout

New mail databases seal custom folder labels by default. Existing databases start in dual-read mode to keep separate SMTP, IMAP and dashboard processes compatible during a rolling update. Upgrade **all** readers and the rollback candidate before setting `sealFolderNames` to true in the private mail configuration. The setting is remembered in the mail database to prevent accidental plaintext writes on restart. Older binaries that predate dual reading cannot interpret new protected names. A rollback must retain a dual reader.

New folders and renames write sealed labels. User-visible names and folder hierarchy continue to work in IMAP and the dashboard. Standard mailbox names remain visible. Legacy folders are not rewritten in place. The database still reveals membership, message sizes and counts. This is server-managed protection and does not require the device-only pilot.

## Authorization database rollout

The account server needs to read authorization state. This protection works independently of the optional device-only vault. Fresh stores use keyed indexes for tokens, codes, sessions and interactions. Existing stores keep their original format while the new reader rolls out. Both formats keep the network interface and token values unchanged.

1. Upgrade the issuer and its rollback target to a version that understands both formats. Keep the 32-byte identity storage key and verify the private configuration outside the state directory.
2. Rehearse on an offline, verified snapshot. With `AUTHNJS_OIDC_CONFIG` pointing to the matching private configuration, run `node services/api/stage-oidc-lookups.mjs /private/snapshot/oidc.sqlite /new/private/directory`. This creates a separate store, verifies every row after reopening it and refuses unknown schemas, missing encrypted records and already-protected stores. It does not activate anything. Treat the entire staging directory as sensitive even on failure.
3. For an authorized cutover, quiesce every writer and make a fresh consistent backup. Repeat the rehearsal on that copy, including integrity checks. Never replace a live database or reuse a stale WAL. Switch only while all writers are stopped. Verify application, session, refresh, device and revoked-grant behavior before reopening access.
4. Roll back with a compatible reader. Do not replay an old snapshot over newer consumption or revocation state. Preserve old backups as sensitive until they expire. Switching the database does not erase historical copies.

## Native custody pilot

`packages/protected-storage/apple` and `packages/protected-storage/android` are isolated native implementations of **additional device** enrollment, protected record access and temporary browser approval. They do not expose an interface to the production dashboard, Expo bundle, browser or app SDK. The private key and scoped encryption material must remain inside a trusted first-party host. Never expose a general signing, decryption or Keychain bridge to downloaded code.

- Apple uses a Secure Enclave signing key and one passcode-protected, user-presence-gated Keychain record per issuer, account and vault. The record contains the vault key and opaque signing key reference. It is device-only and non-synchronizable. The host must handle lost access through the recovery flow. See [Apple Keychain accessibility](https://developer.apple.com/documentation/security/ksecattraccessiblewhenpasscodesetthisdeviceonly) and [Secure Enclave signing](https://developer.apple.com/documentation/cryptokit/secureenclave/p256/signing/privatekey).
- The Android adapter is limited to the pilot on API 31 or newer with a secure screen lock. It requires authenticated hardware-backed P-256 and AES keys. The 61-byte local record in the no-backup directory holds a version, nonce and sealed vault key. A trusted host must request strong biometric or device-credential confirmation before protected operations. The 30-second authentication window and live lock checks are supplemented by the unlocked-device flag on API 35 and later. See [Keystore](https://developer.android.com/privacy-and-security/keystore), [security levels](https://developer.android.com/reference/android/security/keystore/KeyInfo#getSecurityLevel()) and the [unlock-state compatibility notes](https://developer.android.com/reference/android/security/keystore/KeyGenParameterSpec.Builder#setUnlockedDeviceRequired(boolean)). These restrictions do not raise the app's normal minimum version.

### Required host sequence

1. Bind to the configured HTTPS issuer, authenticated opaque account and current vault. Serialize device operations. Pin the existing device public key through an independent trusted channel. Hold the pending recipient only in memory. Compare the fingerprint on both screens. Expire the request after at most five minutes and close pending state on backgrounding, cancellation or account change.
2. Submit the signed proof to the receive-only claim. Bind the response to the pending request, verify the existing device signature and reopen the saved keys. Only after readback and a fresh account check submit the same proof to finalize. If the reply is lost, check membership before retrying or offering to remove the pending local record. Never overwrite another enrollment or delete a device on a timeout.
3. Before and after each operation check fresh account, device and collection eligibility. Atomically reject stale revisions in a durable device index. Never authorize from cached enrollment. If the account changes, do not release the result. Confirm the recipient, collection and deadline in the trusted UI before approving a browser. The browser receives one wrapped collection key. Existing signed revocation removes future service access. Previously seen plaintext cannot be recalled.
4. To run the synthetic round trips use `node packages/protected-storage/checks/interop.mjs apple` on macOS with Swift 6 or `node packages/protected-storage/checks/interop.mjs android` with JDK 17. The adapters under `checks/` use disposable in-memory keys only. Keep them out of signed clients. They cover wire compatibility, scope, corruption, stale revisions, duplicate enrollment, cancellation, browser access and revocation. They cannot establish hardware-backed storage.

The host still needs trusted enrollment and consent screens, a device-bound persistent revision index, real authenticated OS prompts and installed recovery testing. Resolve interrupted enrollments explicitly, including orphaned Android aliases. Require independent security review before a production rollout. No production enrollment, key replacement or user migration is enabled here.

### Optional DAV resource name migration

Add `--seal-dav-names` as the final argument to the offline `stage-account-metadata.mjs` command for an **unpublished** snapshot copy. The staged accounts database authenticates the existing object body and size, replaces the locator with an HMAC and seals the original label with an independent AES-GCM key. Each label is bound to the owner, collection and keyed locator. The operation reads back each label and payload before publishing its output. Repetition authenticates existing rows and leaves them unchanged. Neither the old schema nor its original backup is rewritten.

Both the active and rollback binaries must understand this column before any swap. Stop all writers, take a final verified snapshot, repeat staging, compare counts, tags, incremental sync and real client reads, then change the complete database under the maintenance procedure. Retain the protected backup and reconcile writes before any restore. Pre-migration API versions cannot safely write this representation. Existing stores keep their prior representation until an operator performs the migration. Server-side name protection does not enable end-to-end account protection.
