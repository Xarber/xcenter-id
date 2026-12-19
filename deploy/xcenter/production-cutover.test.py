import os
from pathlib import Path
import subprocess
import tempfile
import textwrap
import unittest


PREVIOUS = "a" * 40
CANDIDATE = "b" * 40
SCRIPT = Path(__file__).with_name("production-cutover.sh")


class CutoverTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.commands = self.root / "commands"
        self.commands.mkdir()
        self.site = self.root / "id.xcenter.it.conf"
        self.original = "    proxy_pass http://127.0.0.1:18800;\n"
        self.site.write_text(self.original)
        self.release = self.root / "releases" / CANDIDATE
        self.release.mkdir(parents=True)
        (self.release / "approved-cutover").write_text(
            f"run=1\nattempt=2\nprevious={PREVIOUS}\nport=18801\n"
        )
        self.deploy = self.root / SCRIPT.name
        script = SCRIPT.read_text().replace("/run/lock/xcenter-id-production.lock", str(self.root / "lock"))
        script = script.replace("/srv/xcenter/data/.xcenter-id-releases", str(self.release.parent))
        script = script.replace("/etc/nginx/sites-enabled/id.xcenter.it.conf", str(self.site))
        script = script.replace('== 0 ]]', '== "$(id -u)" ]]')
        self.deploy.write_text(script)
        self.write_command(self.root / "production-readiness.sh", f"""
            printf 'live_revision={PREVIOUS}\n'
            printf 'backup_created_utc=%s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
        """)
        self.write_command(self.commands / "findmnt", "echo /srv/xcenter/data")
        self.write_command(self.commands / "sleep", "true")
        self.write_command(self.commands / "nginx", 'echo validate >> "$TEST_LOG"')
        self.write_command(self.commands / "systemctl", 'echo "$*" >> "$TEST_LOG"')
        self.write_command(self.commands / "curl", f"""
            case "$*" in
              *openid-configuration*) echo '{{"issuer":"https://id.xcenter.it","code_challenge_methods_supported":["S256"]}}' ;;
              *account/files*) echo 401 ;;
              *http://127.0.0.1:18801/revision.txt*) echo "{CANDIDATE}" ;;
              *https://id.xcenter.it/revision.txt*)
                if [[ -z "$REJECT_PUBLIC" ]] && [[ "$(cat "$TEST_SITE")" == *:18801* ]]; then
                  echo "{CANDIDATE}"
                else
                  echo "{PREVIOUS}"
                fi ;;
              *) exit 1 ;;
            esac
        """)
        self.log = self.root / "events"

    def write_command(self, path, body):
        path.write_text("#!/usr/bin/env bash\n" + textwrap.dedent(body))
        path.chmod(0o700)

    def cutover(self, reject="", run=1):
        return subprocess.run(
            ["bash", str(self.deploy), f"deploy {run} 2 {CANDIDATE}"],
            env={**os.environ, "PATH": f"{self.commands}:{os.environ['PATH']}",
                 "SSH_ORIGINAL_COMMAND": "", "TEST_SITE": str(self.site),
                 "TEST_LOG": str(self.log), "REJECT_PUBLIC": reject},
            capture_output=True, text=True, timeout=15
        )

    def test_cutover_preserves_previous_configuration(self):
        result = self.cutover()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("cutover=passed", result.stdout)
        self.assertIn(":18801;", self.site.read_text())
        record, = self.release.glob("cutover.*")
        self.assertEqual((record / "previous.conf").read_text(), self.original)
        self.assertIn("start xcenter-id-backup.service\nvalidate\nreload nginx", self.log.read_text())

    def test_failed_public_check_restores_previous_configuration(self):
        result = self.cutover(reject="1")
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(self.site.read_text(), self.original)
        record, = self.release.glob("cutover.*")
        self.assertEqual((record / "result").read_text(), "cutover=rolled-back\n")
        self.assertEqual(self.log.read_text().count("reload nginx"), 2)

    def test_unapproved_run_has_no_side_effects(self):
        self.assertNotEqual(self.cutover(run=9).returncode, 0)
        self.assertFalse(self.log.exists())
        self.assertEqual(self.site.read_text(), self.original)


if __name__ == "__main__":
    unittest.main()
