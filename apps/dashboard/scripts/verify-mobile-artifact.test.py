# SPDX-License-Identifier: AGPL-3.0-only
"""The build receipt must describe what Expo will select at runtime."""
from pathlib import Path
import hashlib
import json
import os
import plistlib
import subprocess
import sys
import tempfile
import unittest
import zipfile

ROOT = Path(__file__).resolve().parents[1]
CERT = (ROOT / 'certs/mobile-update-certificate.pem').read_bytes()
EXPO = json.loads((ROOT / 'app.json').read_text())['expo']
REV = '6' * 40
MANAGED = 'a' * 40


def write_package(file, variant, runtime):
    with zipfile.ZipFile(file, 'w') as archive:
        if variant in ('apk', 'aab'):
            prefix = 'base/assets/' if variant == 'aab' else 'assets/'
            archive.writestr(prefix + 'xid-binary-revision.txt', REV)
            archive.writestr(prefix + 'fingerprint', runtime)
        else:
            prefix = ('Payload/' if variant == 'ipa' else '') + 'Dashboard.app/'
            archive.writestr(prefix + 'Info.plist', plistlib.dumps({
                'XIDBinaryRevision': REV,
                'CFBundleIdentifier': EXPO['ios']['bundleIdentifier'],
                'CFBundleVersion': EXPO['ios']['buildNumber'],
                'CFBundleShortVersionString': EXPO['version'],
            }))
            archive.writestr(prefix + 'Expo.plist', plistlib.dumps({
                'EXUpdatesEnabled': True,
                'EXUpdatesRequestHeaders': EXPO['updates']['requestHeaders'],
                'EXUpdatesCheckOnLaunch': 'ERROR_RECOVERY_ONLY',
                'EXUpdatesURL': EXPO['updates']['url'],
                'EXUpdatesCodeSigningMetadata': EXPO['updates']['codeSigningMetadata'],
                'EXUpdatesCodeSigningCertificate': CERT.decode(),
                'EXUpdatesRuntimeVersion': 'file:fingerprint',
            }))
            archive.writestr(prefix + 'EXUpdates.bundle/fingerprint', runtime)


class ArtifactChecks(unittest.TestCase):
    def verify(self, variant, runtime, missing=False):
        platform = 'ios' if variant in ('ipa', 'zip') else 'android'
        with tempfile.TemporaryDirectory() as work:
            folder = Path(work)
            artifact = folder / ('fixture.' + variant)
            receipt = folder / 'source.json'
            out = folder / 'result.json'
            write_package(artifact, variant, runtime)
            receipt.write_text(json.dumps({
                'workflow': 'managed', 'publicationAuthorized': False,
                'platform': platform, 'revision': REV, 'requireManagedRuntime': True,
                'runtimeVersion': MANAGED,
                'nativeInputs': [
                    {'path': 'modules/' + name + '/' + platform, 'hash': 'c' * 40}
                    for name in ('xid-file-drop', 'xid-protection') if name != missing
                ],
                'certificateSha256': hashlib.sha256(CERT).hexdigest(),
            }))
            env = dict(os.environ, GITHUB_ACTIONS='true', GITHUB_SHA=REV,
                       GITHUB_RUN_ID='1', GITHUB_RUN_ATTEMPT='1')
            base = [sys.executable, str(ROOT / 'scripts/verify-mobile-artifact.py'), str(artifact)]
            run = subprocess.run([*base, str(receipt), str(out), '--bind-compiled'],
                                 env=env, capture_output=True, text=True)
            if runtime != MANAGED or missing:
                self.assertNotEqual(run.returncode, 0)
                self.assertIn('Missing native module' if missing else 'Expo runtime differs', run.stderr)
                self.assertFalse(out.exists())
            else:
                self.assertEqual(run.returncode, 0, run.stderr)
                again = folder / 'again.json'
                subprocess.run([*base, str(out), str(again)], check=True,
                               stdout=subprocess.DEVNULL, env=env)
                self.assertEqual(json.loads(out.read_text()), json.loads(again.read_text()))

    def test_round_trip(self):
        for v in ('ipa', 'zip', 'apk', 'aab'):
            with self.subTest(v): self.verify(v, MANAGED)

    def test_generated_drift(self):
        for v in ('ipa', 'zip', 'apk', 'aab'):
            with self.subTest(v): self.verify(v, 'b' * 40)

    def test_missing_platform_input(self):
        for v in ('ipa', 'apk'):
            for name in ('xid-file-drop', 'xid-protection'):
                with self.subTest(v, module=name): self.verify(v, MANAGED, missing=name)


if __name__ == '__main__':
    unittest.main()
