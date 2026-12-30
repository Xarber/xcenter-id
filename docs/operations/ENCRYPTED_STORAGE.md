# Required application encryption

The identity, registry, token, personal file, service data, mail and sample stores all use the same mandatory [database boundary](../../services/api/secure-database.mjs). This includes profiles, events, reminders, contacts, file transfers, permission and tracking state, session records, quotas, the previous clear lookup columns, indexes and SQLite journals. The API, SMTP, IMAP and verification processes need the same application key. This is separate from optional Advanced Data Protection (ADP). Ordinary clients continue using their existing requests.

## Trust and access

The service uses SQLite3 Multiple Ciphers via the locked Node 24 driver. It derives a purpose-specific key from 32 server-generated random bytes using HKDF-SHA-256. The driver applies its salted ChaCha20-Poly1305 page format. Schema access authenticates before the first write. The key stays out of SQL text. Private keys and profile configuration must be mounted read-only and independently of the data. A missing, malformed, symlinked, hard-linked or group/world-readable key prevents persistent database access. A missing key never generates a replacement. A wrong key, unencrypted input or an existing zero-length store is an error. The in-memory directory search table has no backing file. SQLite temporary storage stays in memory. Media decoders use an isolated, memory-backed scratch directory.

The copy of a storage disk or a database backup alone should reveal neither user content nor index entries. It can reveal file sizes, timing, paths and activity. The host can decrypt standard data for approved operations. Administrator access to the operating system, current server memory, credentials with service access or a compromised authorized client is outside this property. Household disk settings have no role in the database format. The existing per-value authentication and encryption, account checks and secure-folder policy remain required. Only ADP uses independent device-held keys for protected content.

An authorized view is a different boundary. [Service exports](../HOSTED_DATA.md) require the correct app-specific age identity to restore. The portal may list object names, sizes, revisions and hashes. The owning backend still needs plaintext in normal API calls. Keep its credentials on the backend. A person who can rotate or obtain a backend credential can exercise its service privileges. Private export identities never appear on the website.

## Provisioning and recovery

1. Provision a random 32-byte file once, with owner-only access, outside the state and backup directories. Mount it at `/config/xid-storage.key` or set the absolute `XID_STORAGE_KEY_FILE`. Keep the mount read-only for service users. Generate a distinct disposable file for an isolated development instance. Test fixtures generate ephemeral keys.
2. Keep the existing identity configuration and previous key material. With `AUTHNJS_OIDC_CONFIG` pointing to the private configuration, run `node storage-recovery.mjs wrap-key "$XID_STORAGE_KEY_FILE" "$new_wrapped_key"` from the API directory. The tool derives a separate archive identity, encrypts and authenticates a complete readback. Keep the private configuration separately protected. Copy the wrapped key and the backups to a separately controlled recovery destination. The wrapped key alone is insufficient.
3. Rehearse `node storage-recovery.mjs restore-key "$wrapped_key" "$new_key"` on an isolated recovery host with the original identity configuration. The output must be new. Compare privately with the working key and run an independent encrypted restore. Never print keys, place them in arguments or container environment values, or replace a working key in place.
4. To wrap a prior private archive, use `node storage-recovery.mjs seal "$source" "$new_age_file"`. A single dash for the source accepts a checked pipeline with pipefail. Verify with `node storage-recovery.mjs verify-archive "$age_file" "$original_sha256"`. Recovery uses `restore-archive "$age_file" "$new_output"` only inside private isolated recovery storage. A failed operation must never be treated as a finished restore. Compare against the original receipt before extracting a trusted archive. Keep historical recovery identities while any dependent archives exist.

## Migration and rollback

Use the locked API dependencies for the exact target platform. Never attach a plain legacy store to a live writer. Lock deployment and backups. Test on a recent verified seven-store backup in an isolated runtime without networking. Bind the input read-only and provision a new independent output directory on the same volume as the final deployment. The operator-only tool accepts trusted data from this application. It must never accept uploaded database files.

```sh
node encrypt-state.mjs encrypt "$read_only_source" "$new_state"
node encrypt-state.mjs verify "$new_state"
node backup.mjs "$new_state" "$new_snapshot"
node encrypt-state.mjs verify "$new_snapshot"
```

The converter checks source integrity and copies each schema, row, signed 64-bit identifier, sequence, index, trigger and version into a newly keyed database. It compares all rows with the input, checks relationships, reopens with the key, and requires unkeyed access to fail. It rejects live sidecars, links, unknown files, nested output and existing targets. Incomplete copies remain private under a temporary name. Retain the protected-folder feature marker, restore its operator ownership, and compare the inventory before switching.

Prepare an encrypted-storage-compatible rollback of the last working application before pausing traffic. Stop all writers including mail, samples and rollback instances. Checkpoint pending journals cleanly. Repeat the conversion on the final, stopped state. Verify and preserve an encrypted recovery copy. Switch the mount and key together for all roles. Check data membership, file accounting, authentication discovery, app origin, TLS, DAV, SMTP and IMAP, then run the updated scheduled backup and rehearse a restore. Release the lock after verification. Prior to accepting new writes the stopped state can be restored. After admitting writes use the compatible rollback on the latest encrypted state. Never point an old, unkeyed runtime at new state or revert live changes to an earlier snapshot.

No procedure here assures erasure of historic free blocks, external archives, operating-system swap, browser caches, device backups or user downloads. Audit those separately. Never silently change storage volume settings.
