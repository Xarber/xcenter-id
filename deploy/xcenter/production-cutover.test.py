import os
import re
from pathlib import Path
import subprocess
import tempfile
import textwrap
import unittest


PREVIOUS = "a" * 40
CANDIDATE = "b" * 40
SCRIPT = Path(__file__).with_name("production-cutover.sh")
SITE = SCRIPT.with_name("id.xcenter.it.conf")


class StaticAssetTests(unittest.TestCase):
    def test_cold_install_has_a_separate_budget_for_public_assets_only(self):
        source = SITE.read_text()
        routes = re.findall(r'location ~ "([^"]+)" \{(.*?)\n    \}', source, re.S)
        limit = 'limit_req zone=xcenter_id_web_assets_per_ip'
        (route, location), = [(pattern, body) for pattern, body in routes if limit in body]
        self.assertEqual(source.count(limit), 1)
        self.assertEqual(source.count('gzip on;'), 1)
        self.assertIn('gzip on;', location)
        self.assertIn('gzip_vary on;', location)
        self.assertIn('gzip_min_length 1024;', location)
        self.assertIn('text/javascript', location)
        self.assertNotIn('application/json', location)
        budget = re.search(r'burst=(\d+) delay=(\d+);', location)
        self.assertIsNotNone(budget)
        burst, delay = map(int, budget.groups())
        # 1.12.0 installs 47 asset paths in one cache.addAll, plus the first page load.
        self.assertGreaterEqual(burst, 53)
        self.assertLess(delay, burst)
        self.assertIn('zone=xcenter_id_web_assets_per_ip:1m rate=', source)
        for path in ('/_expo/static/js/web/index-abc.js', '/assets/node_modules/@expo/a.woff2',
                     '/assets/onboarding/phone.png'):
            self.assertRegex(path, route)
        for path in ('/', '/account/files', '/account/contacts', '/oauth/authorize',
                     '/desktop-bundles/current/manifest.json', '/mobile-updates/manifest',
                     '/peerjs/peerjs', '/assets-private/key', '/settings'):
            self.assertNotRegex(path, route)
        for header in ('Cookie', 'Authorization'):
            self.assertIn(f'proxy_set_header {header} "";', location)
        self.assertIn('limit_except GET { deny all; }', location)
        self.assertIn('limit_req zone=xcenter_id_per_ip burst=50 nodelay;', source.split('location / {')[-1])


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
              *well-known/caldav*|*well-known/carddav*)
                [[ "$*" == *"X-Forwarded-Host: id.xcenter.it"* && "$*" == *"-X PROPFIND"* ]] || exit 1
                base="https://id.xcenter.it"
                if [[ "$*" == *http://127.0.0.1:18801/* ]]; then base="http://127.0.0.1:18801"; fi
                if [[ "$REJECT_PUBLIC" == bad-home && "$base" == http:* ]]; then echo 308:$base/dav/missing/; exit; fi
                if [[ "$*" == *carddav* ]]; then echo "308:$base/dav/contacts/"; else echo "308:$base/dav/calendar/"; fi ;;
              *dav/calendar/*|*dav/contacts/*)
                if [[ "$REJECT_PUBLIC" == bad-auth && "$*" == *http://127.0.0.1:18801/* ]]; then echo 200; else echo 401; fi ;;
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

    def test_every_dashboard_route_switches_with_the_api(self):
        original = SITE.read_text().replace('127.0.0.1:18796', '127.0.0.1:18800')
        self.site.write_text(original)
        result = self.cutover()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.site.read_text(), original.replace('127.0.0.1:18800', '127.0.0.1:18801'))
        record, = self.release.glob('cutover.*')
        self.assertEqual((record / 'previous.conf').read_text(), original)

    def test_failed_public_check_restores_previous_configuration(self):
        result = self.cutover(reject="1")
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(self.site.read_text(), self.original)
        record, = self.release.glob("cutover.*")
        self.assertEqual((record / "result").read_text(), "cutover=rolled-back\n")
        self.assertEqual(self.log.read_text().count("reload nginx"), 2)

    def test_wrong_dav_home_or_anonymous_access_prevents_switch(self):
        for rejection in ("bad-home", "bad-auth"):
            with self.subTest(rejection=rejection):
                result = self.cutover(reject=rejection)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn("staged loopback candidate failed", result.stderr)
                self.assertFalse(self.log.exists())
                self.assertEqual(self.site.read_text(), self.original)

    def test_unapproved_run_has_no_side_effects(self):
        self.assertNotEqual(self.cutover(run=9).returncode, 0)
        self.assertFalse(self.log.exists())
        self.assertEqual(self.site.read_text(), self.original)


if __name__ == "__main__":
    unittest.main()
