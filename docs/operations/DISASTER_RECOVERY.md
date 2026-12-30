# Database recovery

**Targets.** The recovery point objective (RPO) is at most 24 hours of lost changes. The recovery time objective (RTO) is two hours to restore service when the appliance, compatible runtime and keys remain available. These are objectives. Same-disk snapshots alone cannot achieve them after loss of the data disk.

## Coverage and trust

The existing systemd timer runs daily after 03:20 appliance time with a delay of up to ten minutes. The service creates a private directory on the data mount. The [encrypted copy tool](ENCRYPTED_STORAGE.md) reads a consistent transaction per database and verifies a newly keyed snapshot. This does not guarantee one transaction spanning all databases. For coordinated schema changes stop writers and capture a final consistent copy. The service checks that the live revision and database inventory stayed stable, runs SQLite checks, records per-file SHA-256 values and atomically publishes the directory. It reserves 2 GiB plus the estimated input databases and WALs. If the runtime cannot start, the job fails closed. Restore capacity before retrying.

Snapshots contain sensitive data even when individual values are encrypted. Access is restricted to the service owner and administrators. Checksums beside the files detect accidental damage. They cannot authenticate a snapshot from an untrusted source. Keep a separate protected copy of the receipt when exporting. Keys, deployment settings, external storage volumes and binaries require their own independent recovery material. Never upload real backups or credentials to a release or CI job.

## Rehearsal

Use a private working directory outside the source snapshot and the application state. Run the following as the unprivileged service identity with the network disabled and Python 3.11 or newer. Supply the revision from the verified deployment record independently.

```sh
python3 -I deploy/xcenter/backup/verify-snapshot.py "$snapshot" "$scratch" "$revision" --encrypted-verifier "$api/encrypt-state.mjs"
```

Encrypted receipts require Node 24 with the matching locked driver and a private read-only storage key. Only for a legacy plaintext rehearsal, omit the encrypted verifier. The verifier requires the complete inventory, private regular files and a matching receipt. It copies into empty scratch space, compares digests, opens each copy as immutable, checks SQLite integrity and foreign keys, compares both files again and removes its own working copies. For historic receipts only, `--legacy` accepts a complete absence of checksums and reports that it could only compare current source and copy. A partial set or mismatch fails in both modes. Keep these checks separate from the application-level rehearsal of authorization, database opening, file reads and DAV discovery with a compatible process. Never send test mail or push notifications from recovery data.

## Incident restore

1. Preserve all originals and identify the newest valid recovery point. Quarantine incomplete `.pending-` directories. Never publish one as a snapshot.
2. Check both volumes and validate a separate restore with the matching keys and signed release. Keep all writers, including mail listeners and external workers, disconnected from rehearsal state.
3. Before replacing live data obtain explicit authorization, identify changes made since the backup, and make a protected copy of current state and its sidecars. Quiesce every writer.
4. Restore to a new directory. Preserve ownership and private modes. Reconcile cross-database references and any separately mounted storage. Never mix a restored SQLite file with an unrelated WAL or SHM.
5. Switch only after validating the isolated copy. Verify the serving revision, authorization rejection, discovery, durable writes and health, then resume workers. If validation fails restore the previous directory and matching binary while writes are still stopped.

The service does not automatically delete successful snapshots. Preserve a recent independent verified copy before any retention changes. Additional failure-isolated storage and external alert delivery require a confirmed destination.
