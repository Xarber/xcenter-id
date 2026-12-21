import os
from pathlib import Path
import subprocess
import tempfile
import unittest


VERIFY = Path(__file__).with_name("verify-mobile-signing-revision.py").resolve()


class NativeReuseTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.directory = Path(temporary.name)
        self.git("init", "-q")
        self.git("config", "commit.gpgsign", "false")  # Disposable fixture only.
        self.git("config", "user.name", "Fixture")
        self.git("config", "user.email", "fixture@example.test")
        self.git("commit", "--allow-empty", "-qm", "compiled baseline")
        self.baseline = self.git("rev-parse", "HEAD")

    def git(self, *args):
        return subprocess.check_output(["git", *args], cwd=self.directory, text=True).strip()

    def add(self, name, symlink=False):
        target = self.directory / name
        target.parent.mkdir(parents=True, exist_ok=True)
        if symlink:
            target.symlink_to("/dev/null")
        else:
            target.write_text("changed")
        self.git("add", "--", name)
        self.git("commit", "-qm", "change")

    def allowed(self, update_only):
        result = subprocess.run(
            ["python3", str(VERIFY)], cwd=self.directory, capture_output=True,
            env={**os.environ, "GITHUB_SHA": self.git("rev-parse", "HEAD"),
                 "XID_NATIVE_SOURCE_REVISION": self.baseline,
                 "XID_MOBILE_UPDATE_ONLY": "true" if update_only else "false"},
        )
        return result.returncode == 0

    def test_dashboard_source_change_requires_update_only_workflow(self):
        self.add("apps/dashboard/src/Example.tsx")
        self.assertTrue(self.allowed(True))
        self.assertFalse(self.allowed(False))

    def test_native_config_change_requires_a_new_native_build(self):
        self.add("apps/dashboard/src/Example.tsx")
        self.add("apps/dashboard/app.json")
        self.assertFalse(self.allowed(True))
        self.assertFalse(self.allowed(False))

    def test_symlink_cannot_substitute_dashboard_source(self):
        self.add("apps/dashboard/src/Example.tsx", symlink=True)
        self.assertFalse(self.allowed(True))

    def test_audited_deployment_change_can_sign_an_unchanged_export(self):
        self.add("deploy/xcenter/production-cutover.sh")
        self.assertTrue(self.allowed(False))
        self.assertFalse(self.allowed(True))


if __name__ == "__main__":
    unittest.main()
