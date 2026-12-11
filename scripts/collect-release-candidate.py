"""Bind the complete installer matrix and signed OTA receipts to one CI run."""

import hashlib
import json
import re
import shutil
import sys
from pathlib import Path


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


def collect(source, target, revision, version, run, attempt):
    if not re.fullmatch(r"[a-f0-9]{40}", revision):
        raise ValueError("Expected a complete source revision")
    if not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", version):
        raise ValueError("Expected a release marketing version")
    if not all(re.fullmatch(r"[1-9][0-9]*", value) for value in (run, attempt)):
        raise ValueError("Expected a workflow run and attempt")

    dashboard_dir = source / f"X-Center-ID-canonical-production-{revision}"
    dashboard = read(dashboard_dir / "receipt.json")
    require_fields(dashboard, {
        "revision": revision, "version": version,
        "workflowRun": run, "workflowAttempt": attempt,
    })
    mobile_dir = source / f"X-Center-ID-signed-mobile-{revision}-{run}-{attempt}"
    mobile = read(mobile_dir / "signing-receipt.json")
    require_fields(mobile, {
        "revision": revision, "version": version,
        "sourceRun": run, "sourceAttempt": attempt,
        "signingRevision": revision, "signingRun": run, "signingAttempt": attempt,
    })
    if set(mobile["platforms"]) != {"ios", "android"} or len(mobile["releases"]) != 2:
        raise ValueError("The OTA candidate must contain both mobile platforms")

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
        directory = source / f"authnjs-{variant}-{revision}"
        name = f"AuthNJS-v{version}-{suffix}"
        receipt = read(directory / "mobile-runtime-receipt.json")
        require_fields(receipt, {"revision": revision, "version": version, "artifact": name})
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
        "dashboardDigest": dashboard["digest"],
        "dashboardSequence": dashboard["sequence"], "assets": assets,
    }, indent=2) + "\n")


if __name__ == "__main__":
    source, target, revision, version, run, attempt = sys.argv[1:]
    collect(Path(source), Path(target), revision, version, run, attempt)
