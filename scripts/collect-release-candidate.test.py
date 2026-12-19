import importlib.util
import json
import tempfile
import unittest
from pathlib import Path


spec = importlib.util.spec_from_file_location(
    "candidate", Path(__file__).with_name("collect-release-candidate.py")
)
candidate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(candidate)


class CandidateTest(unittest.TestCase):
    def test_complete_matrix_and_tampered_asset(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            sha, version, run, attempt = "a" * 40, "1.9.13", "101", "1"

            def write(directory, name, data):
                path = root / directory / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(data)
                return path

            def receipt(directory, name, value):
                write(directory, name, json.dumps(value).encode())

            dashboard = {
                "revision": sha, "version": version,
                "workflowRun": run, "workflowAttempt": attempt,
                "digest": "b" * 64, "sequence": 9001,
            }
            receipt(f"X-Center-ID-canonical-production-{sha}", "receipt.json", dashboard)
            receipt(f"X-Center-ID-signed-mobile-{sha}-{run}-{attempt}", "signing-receipt.json", {
                "revision": sha, "version": version, "sourceRun": run,
                "sourceAttempt": attempt, "signingRevision": sha, "signingRun": run,
                "signingAttempt": attempt, "platforms": {"ios": {}, "android": {}},
                "releases": [{}, {}],
            })

            for variant, suffix in {
                "ios-device": "ios-unsigned.ipa",
                "ios-simulator": "ios-simulator.app.zip",
                "android-apk": "android-universal.apk",
                "android-aab": "android.aab",
            }.items():
                directory = f"authnjs-{variant}-{sha}"
                name = f"AuthNJS-v{version}-{suffix}"
                file = write(directory, name, b"synthetic native packaging fixture")
                receipt(directory, "mobile-runtime-receipt.json", {
                    "revision": sha, "version": version, "artifact": name,
                    "artifactSha256": candidate.digest(file), "artifactBytes": file.stat().st_size,
                    "runtimeVerified": True,
                })

            for variant, suffixes in {
                "mac-arm64": ["dmg"], "mac-x64": ["dmg"],
                "windows-x64": ["exe"], "linux-x64": ["AppImage", "deb"],
            }.items():
                directory = f"X-Center-ID-release-desktop-{variant}-{sha}"
                receipt(directory, "dashboard-receipt.json", dashboard)
                write(directory, "source-commit.txt", (sha + "\n").encode())
                sums = []
                for suffix in suffixes:
                    name = f"X-Center-ID-{version}-{variant}.{suffix}"
                    file = write(directory, name, b"synthetic desktop packaging fixture")
                    sums.append(f"{candidate.digest(file)}  {name}\n")
                write(directory, "SHA256SUMS", "".join(sums).encode())

            target = root / "output"
            candidate.collect(root, target, sha, version, run, attempt)
            self.assertEqual(len(json.loads((target / "candidate.json").read_text())["assets"]), 9)
            metadata = {
                "head_repository": {"full_name":"Xarber/xcenter-id"},
                "head_branch":"main", "conclusion":"success", "status":"completed",
                "event":"push", "path":".github/workflows/production-release.yml",
                "head_sha":sha, "id":int(run), "run_attempt":int(attempt),
            }
            self.assertEqual(candidate.verify(target, metadata, "Xarber/xcenter-id")["revision"], sha)
            with self.assertRaisesRegex(ValueError, "head_branch"):
                candidate.verify(target, {**metadata,"head_branch":"testing"}, "Xarber/xcenter-id")
            with self.assertRaisesRegex(ValueError, "workflowAttempt"):
                candidate.verify(target, {**metadata,"run_attempt":2}, "Xarber/xcenter-id")
            installer = next(target.glob("*.ipa"))
            installer.write_bytes(b"tampered")
            with self.assertRaisesRegex(ValueError, "integrity"):
                candidate.verify(target, metadata, "Xarber/xcenter-id")
            file.write_bytes(b"tampered")
            with self.assertRaisesRegex(ValueError, "integrity"):
                candidate.collect(root, root / "bad-output", sha, version, run, attempt)
            self.assertFalse((root / "bad-output").exists())


if __name__ == "__main__":
    unittest.main()
