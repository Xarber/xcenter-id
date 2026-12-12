import hashlib
import importlib.util
import plistlib
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile


spec = importlib.util.spec_from_file_location('altsource', Path(__file__).with_name('generate-altsource.py'))
altsource = importlib.util.module_from_spec(spec)
spec.loader.exec_module(altsource)


class AltSourceTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.ipa = Path(temporary.name) / 'device.ipa'
        self.info = {
            'CFBundleIdentifier': 'com.xarber.authnjs.dashboard',
            'CFBundleSupportedPlatforms': ['iPhoneOS'],
            'CFBundleShortVersionString': '1.9.14',
            'CFBundleVersion': '60',
            'MinimumOSVersion': '16.0',
            'XIDBinaryRevision': 'a' * 40,
        }
        self.receipt = {
            'state': 'Verified', 'commit': 'a' * 40, 'channel': 'nightly', 'date': '2026-12-12',
            'downloadURL': 'https://github.com/Xarber/xcenter-id/releases/download/nightly/device.ipa',
            'entitlements': ['com.apple.security.application-groups'],
            'notes': 'Nightly fixture', 'version': '1.9.14', 'buildVersion': '60',
            'screenshots': ['https://example.test/ios.png'],
        }

    def generate(self):
        with ZipFile(self.ipa, 'w') as archive:
            archive.writestr('Payload/Device.app/Info.plist', plistlib.dumps(self.info))
        self.receipt['sha256'] = hashlib.sha256(self.ipa.read_bytes()).hexdigest()
        return altsource.generate(self.ipa, self.receipt)

    def test_nightly_uses_device_metadata(self):
        source = self.generate()
        self.assertEqual(source['name'], 'X-Center ID Nightly')
        self.assertEqual(source['apps'][0]['versions'][0]['size'], self.ipa.stat().st_size)
        self.assertEqual(source['apps'][0]['screenshots'], ['https://example.test/ios.png'])

    def test_rejects_expiring_action_download(self):
        self.receipt['downloadURL'] = 'https://github.com/Xarber/xcenter-id/actions/artifacts/device.ipa'
        with self.assertRaisesRegex(ValueError, 'permanent HTTPS IPA'):
            self.generate()

    def test_rejects_wrong_binary_revision(self):
        self.info['XIDBinaryRevision'] = 'b' * 40
        with self.assertRaisesRegex(ValueError, 'source does not match'):
            self.generate()


if __name__ == '__main__':
    unittest.main()
