#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""Rehearse a database-only restore offline, never opening the originals in SQLite."""
import argparse
import hashlib
import os
from pathlib import Path
import re
import shutil
import sqlite3
import stat
import subprocess
import tempfile
from datetime import datetime, timezone

REQUIRED = {name + ".sqlite" for name in (
    "accounts", "app-data", "apps", "mail", "oidc", "sample-data", "user-files"
)}
RECEIPT = "backup-receipt.txt"


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def checksum(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def verify(snapshot, scratch, revision, legacy=False, verifier=None):
    require(re.fullmatch(r"[a-f0-9]{40}", revision), "Expected a full revision")
    for folder in (snapshot, scratch):
        require(folder.resolve() == folder.absolute() and folder.is_dir(), "Use physical directories")
    require(snapshot.resolve() not in (scratch.resolve(), *scratch.resolve().parents), "Separate scratch required")
    require(not (snapshot.stat().st_mode & 0o077), "Source must be private")
    names = set()
    for path in snapshot.iterdir():
        info = path.lstat()
        require(stat.S_ISREG(info.st_mode) and info.st_nlink == 1 and not info.st_mode & 0o077,
                "Unexpected file type, link or permissions")
        if path.name != RECEIPT:
            require(re.fullmatch(r"[a-z][a-z-]*\.sqlite", path.name), "Unexpected snapshot entry")
            names.add(path.name)
    require(names >= REQUIRED, "Incomplete database set")
    receipt = snapshot / RECEIPT
    require(receipt.stat().st_size <= 16384, "Receipt too large")
    metadata = {}
    for line in receipt.read_text("ascii").splitlines():
        key, value = line.split("=", 1)
        require(key not in metadata, "Ambiguous receipt")
        metadata[key] = value
    require(metadata.get("format") == "1" and metadata.get("quick_check") == "passed" and
            metadata.get("source_revision") == revision and metadata.get("databases") == str(len(names)) and
            metadata.get("source_container") == "xcenter-id-public-" + revision[:7], "Invalid snapshot receipt")
    cipher = metadata.get("encryption")
    require(cipher in (None, "xid-pages-v1"), "Unsupported encryption")
    require((cipher is None) == (verifier is None), "Use the matching encrypted verifier")
    if cipher:
        require(not legacy and verifier.is_absolute() and verifier.resolve() == verifier and
                verifier.name == "encrypt-state.mjs" and verifier.is_file(), "Invalid encrypted verifier")
    timestamp = datetime.strptime(metadata["created_utc"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    require(timestamp <= datetime.now(timezone.utc), "Invalid receipt time")
    digest_names = {k[7:] for k in metadata if k.startswith("sha256.")}
    require(digest_names == names or legacy and not digest_names, "Missing or unexpected checksum")
    size = sum((snapshot / name).stat().st_size for name in names)
    require(shutil.disk_usage(scratch).free >= size + 256 * 1024**2, "Insufficient scratch space")
    with tempfile.TemporaryDirectory(dir=scratch, prefix=".xid-restore.") as restore:
        for name in sorted(names):
            source, out = snapshot / name, Path(restore) / name
            digest = checksum(source)
            if digest_names:
                require(digest == metadata["sha256." + name], "Stored checksum mismatch")
            shutil.copyfile(source, out)
            out.chmod(0o400)
            require(checksum(out) == digest, "Copy checksum mismatch")
            if cipher:
                continue
            db = sqlite3.connect(out.resolve().as_uri() + "?mode=ro&immutable=1", uri=True)
            try:
                db.execute("PRAGMA trusted_schema=OFF")
                require(db.execute("PRAGMA quick_check").fetchall() == [("ok",)], "Integrity check failed")
                require(db.execute("PRAGMA foreign_key_check").fetchone() is None, "Relationship check failed")
            finally:
                db.close()
            require(checksum(out) == digest == checksum(source), "Files changed during rehearsal")
        if cipher:
            subprocess.run(["node", str(verifier), "verify", restore], check=True,
                           timeout=600, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL)
            for name in sorted(names):
                require(checksum(Path(restore) / name) == checksum(snapshot / name) ==
                        metadata["sha256." + name], "Changed encrypted copy")
    return len(names), size, bool(digest_names)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path)
    parser.add_argument("scratch", type=Path)
    parser.add_argument("revision")
    parser.add_argument("--legacy", action="store_true", help="Allow a historic receipt with no file digests")
    parser.add_argument("--encrypted-verifier", type=Path,
                        help="Absolute path of the reviewed API encrypt-state.mjs, using Node 24 and XID_STORAGE_KEY_FILE")
    args = parser.parse_args()
    require(os.geteuid() != 0, "Run as an unprivileged operator")
    os.umask(0o077)
    count, size, hashes = verify(args.snapshot, args.scratch, args.revision, args.legacy, args.encrypted_verifier)
    print(f"Restored {count} databases ({size} bytes), SQLite integrity and relationships OK.")
    print("Stored checksums matched." if hashes else "Legacy snapshot. Compared current source and copy only.")
