import importlib.util
import json
import tempfile
import unittest
from release_attempts import attempts, NATIVE_JOBS, DASHBOARD, SIGNING
from pathlib import Path


spec = importlib.util.spec_from_file_location(
    "candidate", Path(__file__).with_name("collect-release-candidate.py")
)
candidate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(candidate)


class CandidateTest(unittest.TestCase):
    def test_github_carries_successful_executions_across_partial_retries(self):
        def job(name, number, **changes):
            return dict(dict(name=name, id=number, run_attempt=number, run_id=11,
                             head_sha="b"*40, status="completed", conclusion="success",
                             runner_id=9, runner_name="runner", started_at="08:31",
                             completed_at="08:58", steps=[{"number": 1, "conclusion": "success"}]),
                        **changes)

        def dashboard(*rows):
            return attempts(rows, 11, "b"*40, 3, "dashboard")["dashboard"]

        first, second, third = [job(DASHBOARD, n) for n in range(1, 4)]
        self.assertEqual(dashboard(third, first, second), "1")
        self.assertEqual(dashboard(first, third), "3")
        for change in (dict(runner_id=10), dict(started_at="09:30"), dict(steps=[]),
                       dict(steps=[{"number": 2}]), dict(completed_at="09:55")):
            self.assertEqual(dashboard(first, second, dict(third, **change)), "3")
        with self.assertRaises(ValueError):
            dashboard(first, second, dict(third, conclusion="cancelled"))
        with self.assertRaises(ValueError):
            dashboard(first, second, dict(third, head_sha="c"*40))

    def test_retry_rejects_missing_failed_or_ambiguous_producers(self):
        def job(name, number=1):
            return dict(name=name, run_attempt=number, head_sha="b"*40,
                        run_id=11, status="completed", conclusion="success")

        def select(jobs):
            return attempts(jobs, 11, "b"*40, 3, "matrix")

        good = [job(name) for name in [*NATIVE_JOBS.values(), DASHBOARD, SIGNING]]
        self.assertEqual(select(good)["signing"], "1")
        retry = job(NATIVE_JOBS["ios-device"], 2)
        for jobs in [
            good[1:], good + [good[0]], good + [retry],
            good + [dict(retry, conclusion="failure")],
            good + [dict(retry, status="queued")],
            good + [dict(retry, run_id=22)], good + [dict(retry, run_attempt=4)],
            good + [dict(retry, head_sha="a"*40)],
            good + [dict(job(SIGNING, 3), conclusion="skipped")],
        ]:
            with self.assertRaises(ValueError):
                select(jobs)
        # API order can differ between pages. Only the latest result counts.
        jobs = [job(SIGNING, 2), retry, dict(good[0], conclusion="failure"), *good[1:]]
        self.assertEqual(select(jobs)["ios-device"], "2")
        self.assertEqual(select(jobs)["android-aab"], "1")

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
                directory = f"xcenter-id-{variant}-{sha}"
                name = f"xcenter-id-v{version}-{suffix}"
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
            # The iOS device job alone needed a second attempt. A later
            # collection-only retry still uses that exact signing attempt.
            jobs = []
            runtime_targets = {}
            for variant, name in NATIVE_JOBS.items():
                number = 2 if variant == "ios-device" else 1
                jobs.append(dict(name=name, head_sha=sha, run_id=int(run), run_attempt=number,
                                 status="completed", conclusion="success"))
                path = root / f"xcenter-id-{variant}-{sha}" / "mobile-runtime-receipt.json"
                device = candidate.read(path)
                runtime = ("c" if variant.startswith("ios") else "d") * 40
                runtime_targets[variant] = dict(workflowAttempt=str(number), runtimeVersion=runtime,
                                                managedRuntimeVersion=runtime, artifactSha256=device["artifactSha256"])
                path.write_text(json.dumps({**device, "workflowRun": run, **runtime_targets[variant]}))
            jobs.extend([dict(jobs[0], name=DASHBOARD, run_attempt=1), dict(jobs[0], name=SIGNING, run_attempt=2)])
            signed = f"X-Center-ID-signed-mobile-{sha}-{run}-2"
            mobile = {
                "revision": sha, "version": version, "sourceRun": run, "sourceAttempt": "2",
                "signingRevision": sha, "signingRun": run, "signingAttempt": "2",
                "platforms": {"ios": {}, "android": {}}, "allNativeRuntimes": True,
                "nativeRuntimeTargets": runtime_targets,
                "releases": [{"platform":"ios","runtimeVersion":"c"*40},
                             {"platform":"android","runtimeVersion":"d"*40}],
            }
            receipt(signed, "signing-receipt.json", mobile)
            retried = root / "retried"
            candidate.collect(root, retried, sha, version, run, "3", jobs)
            result = candidate.verify(retried, {**metadata, "run_attempt": 3}, "Xarber/xcenter-id")
            self.assertEqual(result["producerAttempts"]["ios-device"], "2")
            self.assertEqual(result["producerAttempts"]["dashboard"], "1")
            for key, wrong in [("artifactSha256", "0"*64), ("workflowAttempt", "1"), ("runtimeVersion", "e"*40)]:
                real = runtime_targets["ios-device"][key]
                runtime_targets["ios-device"][key] = wrong
                receipt(signed, "signing-receipt.json", mobile)
                with self.assertRaises(ValueError):
                    candidate.collect(root, root / "invalid", sha, version, run, "3", jobs)
                runtime_targets["ios-device"][key] = real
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
