import importlib.util
import json
import plistlib
import subprocess
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch


spec = importlib.util.spec_from_file_location("nightly", Path(__file__).with_name("nightly-distribution.py"))
nightly = importlib.util.module_from_spec(spec)
spec.loader.exec_module(nightly)


class NightlyTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.directory = Path(temporary.name)
        self.revision = "a" * 40
        self.version = "1.9.14"
        (self.directory / "candidate.json").write_text(json.dumps({
            "version": self.version, "revision": self.revision, "workflowRun": "123", "workflowAttempt": "1",
        }))
        self.info = {
            "CFBundleIdentifier": nightly.APP_ID, "CFBundleShortVersionString": self.version,
            "CFBundleVersion": "60", "CFBundleSupportedPlatforms": ["iPhoneOS"],
            "XIDBinaryRevision": self.revision, "MinimumOSVersion": "16.0",
        }
        self.badging = (
            f"package: name='{nightly.APP_ID}' versionCode='60' versionName='{self.version}'\n"
            "sdkVersion:'24'\n"
        )
        self.signer = f"Signer #1 certificate SHA-256 digest: {nightly.ANDROID_SIGNER}\n"

    def inspect(self):
        with zipfile.ZipFile(self.directory / f"xcenter-id-v{self.version}-ios-unsigned.ipa", "w") as archive:
            archive.writestr("Payload/X-Center ID.app/Info.plist", plistlib.dumps(self.info))
        with patch.object(subprocess, "check_output", side_effect=[self.badging, self.signer]):
            return nightly.inspect(self.directory, "aapt", "apksigner", "Xarber/xcenter-id")

    def test_exact_native_distribution(self):
        current = self.inspect()
        self.assertEqual(current["tag"], "nightly-60-60-aaaaaaaaaaaa")
        self.assertEqual(current["android"]["minimumSdk"], 24)
        self.assertEqual(current["ios"]["minimumOS"], "16.0")

    def test_build_tools_37_and_strict_single_certificate(self):
        for scheme in ("V3.0", "V3.1"):
            self.signer = f"{scheme} Signer: certificate SHA-256 digest: {nightly.ANDROID_SIGNER}\n"
            self.assertEqual(self.inspect()["android"]["signerSha256"], nightly.ANDROID_SIGNER)
        good = self.signer
        for line in ("", good + good, good + "Signer #2 certificate SHA-256 digest: " + "1" * 64,
                     good.replace(nightly.ANDROID_SIGNER, "0" * 64), good.replace("V3.1", "UNKNOWN")):
            self.signer = line
            with self.assertRaisesRegex(ValueError, "signing identity"):
                self.inspect()

    def test_wrong_signer_and_simulator_refused(self):
        original_signer = self.signer
        self.signer = "Signer #1 certificate SHA-256 digest: " + "b" * 64
        with self.assertRaisesRegex(ValueError, "signing identity"):
            self.inspect()
        self.signer = original_signer
        self.info["CFBundleSupportedPlatforms"] = ["iPhoneSimulator"]
        with self.assertRaisesRegex(ValueError, "iOS installation metadata"):
            self.inspect()

    def test_version_floor_and_stable_monotonicity(self):
        current = self.inspect()
        assets = [{"name": "xcenter-id-v1.9.13-android-universal.apk"}]
        nightly.check_history(current, [[{"tag_name": "stable-59-59-bbbbbbbbbbbb", "assets": assets}]])
        with self.assertRaisesRegex(ValueError, "advance"):
            nightly.check_history(current, [[{"tag_name": "stable-60-59-bbbbbbbbbbbb", "assets": assets}]])
        with self.assertRaisesRegex(ValueError, "baseline"):
            nightly.check_history(current, [[{"tag_name": "v1.9.13", "assets": assets}]])
        self.info["CFBundleVersion"] = "59"
        with self.assertRaisesRegex(ValueError, "advance"):
            self.inspect()


if __name__ == "__main__":
    unittest.main()
