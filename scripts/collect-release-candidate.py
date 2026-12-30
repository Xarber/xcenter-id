"""Bind the complete installer matrix and signed OTA receipts to one CI run."""

import hashlib
import json
import re
import shutil
import sys
from pathlib import Path
from release_attempts import attempts


def digest(path):
    if path.is_symlink() or not path.is_file() or not path.stat().st_size:
        raise ValueError(f"Missing or invalid artifact: {path.name}")
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def read(path):
    return json.loads(path.read_text())


def require_fields(receipt, expected):
    for key, value in expected.items():
        if str(receipt.get(key)) != value:
            raise ValueError(f"Release receipt does not match expected {key}")


def checksums(directory):
    entries = {}
    for line in (directory / "SHA256SUMS").read_text().splitlines():
        match = re.fullmatch(r"([0-9a-f]{64}) [ *]([A-Za-z0-9_.+-]+)", line)
        if not match:
            raise ValueError("Invalid installer checksum entry")
        checksum, name = match.groups()
        if name in entries:
            raise ValueError(f"Duplicate checksum for {name}")
        entries[name] = checksum
    return entries


def collect(source, target, revision, version, run, attempt, jobs=None):
    if not re.fullmatch(r"[a-f0-9]{40}", revision):
        raise ValueError("Expected a complete source revision")
    if not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", version):
        raise ValueError("Expected a release marketing version")
    if not all(re.fullmatch(r"[1-9][0-9]*", value) for value in (run, attempt)):
        raise ValueError("Expected a workflow run and attempt")

    producers = attempts(jobs, run, revision, attempt, "matrix") if jobs is not None else {}
    signing = producers.get("signing", attempt)
    dashboard_dir = source / f"X-Center-ID-canonical-production-{revision}"
    dashboard = read(dashboard_dir / "receipt.json")
    require_fields(dashboard, {
        "revision": revision, "version": version,
        "workflowRun": run, "workflowAttempt": producers.get("dashboard", attempt),
    })
    mobile_dir = source / f"X-Center-ID-signed-mobile-{revision}-{run}-{signing}"
    mobile = read(mobile_dir / "signing-receipt.json")
    require_fields(mobile, {
        "revision": revision, "version": version,
        "sourceRun": run, "sourceAttempt": signing,
        "signingRevision": revision, "signingRun": run, "signingAttempt": signing,
    })
    if set(mobile["platforms"]) != {"ios", "android"}:
        raise ValueError("The OTA candidate must contain both mobile platforms")
    if mobile.get("allNativeRuntimes") is True:
        targets = mobile["nativeRuntimeTargets"]
        required_runtimes = {
            (platform, targets[target]["runtimeVersion"])
            for platform, target in [
                ("ios", "ios-device"), ("ios", "ios-simulator"),
                ("android", "android-apk"), ("android", "android-aab"),
            ]
        }
        published_runtimes = [
            (release["platform"], release["runtimeVersion"])
            for release in mobile["releases"]
        ]
        if len(published_runtimes) != len(required_runtimes) or set(published_runtimes) != required_runtimes:
            raise ValueError("The OTA candidate must cover every compiled mobile runtime")
    elif producers:
        raise ValueError("Missing compiled runtime coverage in the signed receipt")
    elif len(mobile["releases"]) != 2:
        raise ValueError("The legacy OTA candidate must contain both mobile platforms")

    assets = {}
    inputs = {}

    def add(directory, names, expected):
        for name in names:
            if name in assets:
                raise ValueError(f"Duplicate installer name: {name}")
            artifact = directory / name
            checksum = digest(artifact)
            if expected.get(name) != checksum:
                raise ValueError(f"Installer integrity check failed: {name}")
            inputs[name] = artifact
            assets[name] = {"sha256": checksum, "bytes": artifact.stat().st_size}

    for variant, suffix in {
        "ios-device": "ios-unsigned.ipa",
        "ios-simulator": "ios-simulator.app.zip",
        "android-apk": "android-universal.apk",
        "android-aab": "android.aab",
    }.items():
        directory = source / f"xcenter-id-{variant}-{revision}"
        name = f"xcenter-id-v{version}-{suffix}"
        receipt = read(directory / "mobile-runtime-receipt.json")
        require_fields(receipt, {"revision": revision, "version": version, "artifact": name})
        if producers:
            require_fields(receipt, {"workflowRun": run, "workflowAttempt": producers[variant]})
            require_fields(targets[variant], {
                "workflowAttempt": producers[variant], "artifactSha256": receipt["artifactSha256"],
                "runtimeVersion": receipt["runtimeVersion"], "managedRuntimeVersion": receipt["managedRuntimeVersion"],
            })
        if receipt.get("runtimeVerified") is not True:
            raise ValueError(f"Missing compiled runtime verification for {variant}")
        add(directory, [name], {name: receipt["artifactSha256"]})
        if receipt["artifactBytes"] != assets[name]["bytes"]:
            raise ValueError(f"Incorrect installer size for {variant}")

    for variant, suffixes in {
        "mac-arm64": [".dmg"],
        "mac-x64": [".dmg"],
        "windows-x64": [".exe"],
        "linux-x64": [".AppImage", ".deb"],
    }.items():
        directory = source / f"X-Center-ID-release-desktop-{variant}-{revision}"
        if (directory / "source-commit.txt").read_text().strip() != revision:
            raise ValueError(f"Incorrect desktop source for {variant}")
        if read(directory / "dashboard-receipt.json") != dashboard:
            raise ValueError(f"Wrong embedded dashboard for {variant}")
        expected = checksums(directory)
        if sorted(Path(name).suffix for name in expected) != sorted(suffixes):
            raise ValueError(f"Missing or unexpected desktop installers for {variant}")
        add(directory, expected, expected)

    target.mkdir()
    for name, artifact in inputs.items():
        shutil.copyfile(artifact, target / name)
    (target / "SHA256SUMS").write_text("".join(
        f"{asset['sha256']}  {name}\n" for name, asset in sorted(assets.items())
    ))
    (target / "candidate.json").write_text(json.dumps({
        "state": "Built", "version": version, "revision": revision,
        "workflowRun": run, "workflowAttempt": attempt,
        "producerAttempts": producers,
        "dashboardDigest": dashboard["digest"],
        "dashboardSequence": dashboard["sequence"], "assets": assets,
    }, indent=2) + "\n")


def verify(directory, metadata, repository):
    if metadata.get("head_repository", {}).get("full_name") != repository:
        raise ValueError("Release candidate comes from a different repository")
    require_fields(metadata, {
        "path": ".github/workflows/production-release.yml", "head_branch": "main",
        "status": "completed", "conclusion": "success",
    })
    if metadata.get("event") not in {"push", "workflow_dispatch"}:
        raise ValueError("Release candidate comes from an unauthorized event")
    if directory.is_symlink() or not directory.is_dir():
        raise ValueError("Missing or invalid candidate directory")
    for filename in ("candidate.json", "SHA256SUMS"):
        path = directory / filename
        if path.is_symlink() or not path.is_file() or path.stat().st_size > 64 * 1024:
            raise ValueError(f"Missing or invalid candidate metadata: {filename}")
    candidate = read(directory / "candidate.json")
    revision = metadata.get("head_sha", "")
    version = candidate.get("version", "")
    if not re.fullmatch(r"[a-f0-9]{40}", revision) or not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", version):
        raise ValueError("Invalid candidate revision or version")
    run,attempt = str(metadata.get("id")),str(metadata.get("run_attempt"))
    if not all(re.fullmatch(r"[1-9][0-9]*", value) for value in (run,attempt)):
        raise ValueError("Invalid production workflow run or attempt")
    require_fields(candidate, {
        "state": "Built", "revision": revision, "workflowRun": run, "workflowAttempt": attempt,
    })
    if not re.fullmatch(r"[a-f0-9]{64}", candidate.get("dashboardDigest", "")):
        raise ValueError("Invalid canonical dashboard digest")
    if type(candidate.get("dashboardSequence")) is not int or candidate["dashboardSequence"] < 1:
        raise ValueError("Invalid canonical dashboard sequence")

    assets = candidate.get("assets", {})
    sums = checksums(directory)
    if not isinstance(assets, dict) or set(assets) != set(sums) or len(assets) != 9:
        raise ValueError("Candidate must contain the complete installer matrix")
    if {path.name for path in directory.iterdir()} != set(assets) | {"SHA256SUMS", "candidate.json"}:
        raise ValueError("Unexpected candidate files")
    native = {
        f"xcenter-id-v{version}-{suffix}" for suffix in (
            "ios-unsigned.ipa", "ios-simulator.app.zip", "android-universal.apk", "android.aab",
        )
    }
    desktop = set(assets) - native
    if not native <= set(assets) or sorted(Path(name).suffix for name in desktop) != [
        ".AppImage", ".deb", ".dmg", ".dmg", ".exe",
    ]:
        raise ValueError("Incomplete native or desktop matrix")
    if not all(re.fullmatch(r"X-Center-ID-[A-Za-z0-9_.+-]+", name) for name in desktop):
        raise ValueError("Invalid desktop installer name")
    for name, info in assets.items():
        path = directory / name
        if digest(path) != sums[name] or info.get("sha256") != sums[name] or info.get("bytes") != path.stat().st_size:
            raise ValueError(f"Installer integrity check failed: {name}")
    return candidate


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--verify":
        _, _, directory, run_metadata, repository = sys.argv
        verified = verify(Path(directory), read(Path(run_metadata)), repository)
        print(f"Verified installer candidate {verified['version']} at {verified['revision']}.")
    else:
        source, target, revision, version, run, attempt, jobs = sys.argv[1:]
        collect(Path(source), Path(target), revision, version, run, attempt, read(Path(jobs))["jobs"])
