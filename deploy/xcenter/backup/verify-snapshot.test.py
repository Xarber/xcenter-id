#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
from pathlib import Path
import runpy
import sqlite3
import tempfile
import unittest

api = runpy.run_path(str(Path(__file__).with_name("verify-snapshot.py")))
verify, checksum = api["verify"], api["checksum"]
revision = "a" * 40


class Recovery(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        base = Path(temporary.name).resolve()
        self.snapshot = base / "snapshot"
        self.scratch = base / "restore"
        for folder in (self.snapshot, self.scratch):
            folder.mkdir(mode=0o700)
        self.receipt = self.snapshot / "backup-receipt.txt"
        self.data = self.snapshot / "accounts.sqlite"
        self.legacy = (f"format=1\nsource_revision={revision}\nsource_container=xcenter-id-public-aaaaaaa\n"
                       "databases=7\ncreated_utc=2026-01-01T00:00:00Z\nquick_check=passed\n")
        for name in sorted(api["REQUIRED"]):
            db = sqlite3.connect(self.snapshot / name)
            db.executescript("CREATE TABLE a(id INTEGER PRIMARY KEY); CREATE TABLE b(x REFERENCES a(id));")
            db.close()
            (self.snapshot / name).chmod(0o600)
        self.seal()

    def seal(self):
        self.receipt.write_text(self.legacy + "".join(
            f"sha256.{name}={checksum(self.snapshot / name)}\n" for name in sorted(api["REQUIRED"])))
        self.receipt.chmod(0o600)

    def verify(self, **args):
        return verify(self.snapshot, self.scratch, revision, **args)

    def tearDown(self):
        self.assertEqual(list(self.scratch.iterdir()), [])

    def test_roundtrip(self):
        before = checksum(self.data)
        self.assertEqual(self.verify(), (7, self.data.stat().st_size * 7, True))
        self.assertEqual(before, checksum(self.data))
        with self.assertRaises(ValueError):
            verify(self.snapshot, self.scratch, "b" * 40)
        with self.assertRaises(ValueError):
            verify(self.snapshot, self.snapshot, revision)

    def test_no_downgrade(self):
        self.receipt.write_text(self.legacy)
        with self.assertRaises(ValueError):
            self.verify()
        self.assertFalse(self.verify(legacy=True)[2])
        self.receipt.write_text(self.legacy + "sha256.accounts.sqlite=" + checksum(self.data))
        with self.assertRaises(ValueError):
            self.verify(legacy=True)
        self.seal()
        self.receipt.write_text(self.receipt.read_text() + "databases=7\n")
        with self.assertRaises(ValueError):
            self.verify()

    def test_mismatch_and_relations(self):
        db = sqlite3.connect(self.data)
        db.execute("INSERT INTO b VALUES(47)")
        db.commit()
        db.close()
        with self.assertRaisesRegex(ValueError, "checksum"):
            self.verify(legacy=True)
        self.seal()
        with self.assertRaisesRegex(ValueError, "Relationship"):
            self.verify()

    def test_missing_or_unrecognized_cipher(self):
        for cipher in ["future-format", "xid-pages-v1"]:
            self.seal()
            self.receipt.write_text(self.receipt.read_text()+f"encryption={cipher}\n")
            with self.assertRaises(ValueError):
                self.verify(legacy=True)
        with self.assertRaises(ValueError):
            self.verify(verifier=self.data)
        self.seal()
        with self.assertRaises(ValueError):
            self.verify(verifier=self.data)

    def test_unexpected_and_missing_files(self):
        unexpected = self.snapshot / "extra"
        unexpected.symlink_to(self.data)
        with self.assertRaises(ValueError):
            self.verify()
        unexpected.unlink()
        self.data.unlink()
        with self.assertRaises(ValueError):
            self.verify()


if __name__ == "__main__":
    unittest.main()
