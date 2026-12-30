"""Verify the native packages selected for an official nightly release."""

import json
import plistlib
import re
import subprocess
import sys
import zipfile
from pathlib import Path


APP_ID = "com.xarber.authnjs.dashboard"
ANDROID_SIGNER = "85b2683b006bd96b629cb62b9c2110653e3c0fdee5e5b7282a1de5e352d4ff44"


def inspect(candidate_dir, aapt, apksigner, repository, channel="nightly"):
    if channel not in {"stable", "nightly"}:
        raise ValueError("Unknown installer release channel")
    candidate = json.loads((candidate_dir / "candidate.json").read_text())
    version = candidate["version"]
    revision = candidate["revision"]
    apk = candidate_dir / f"xcenter-id-v{version}-android-universal.apk"
    ipa = candidate_dir / f"xcenter-id-v{version}-ios-unsigned.ipa"

    badging = subprocess.check_output([aapt, "dump", "badging", str(apk)], text=True)
    package = re.search(
        r"^package: name='([^']+)' versionCode='([1-9][0-9]*)' versionName='([^']+)'",
        badging,
        re.MULTILINE,
    )
    if not package or package[1] != APP_ID or package[3] != version:
        raise ValueError("Unexpected compiled Android package or marketing version")
    sdk = re.search(r"^sdkVersion:'([0-9]+)'$", badging, re.MULTILINE)
    if not sdk:
        raise ValueError("Missing compiled Android minimum SDK")
    certificates = subprocess.check_output(
        [apksigner, "verify", "--print-certs", str(apk)], text=True
    )
    # Build Tools 37 prefixes the active signing scheme. Older versions
    # enumerate signers instead. Preserve the one-certificate requirement
    # and fail closed on additional, malformed or unfamiliar signer records.
    rows = [line for line in certificates.splitlines() if "certificate SHA-256 digest:" in line]
    certificate = re.compile(
        r"(?:Signer #1|V3\.[01] Signer:) certificate SHA-256 digest: ([0-9a-f]{64})"
    )
    match = certificate.fullmatch(rows[0]) if len(rows) == 1 else None
    if not match or match[1] != ANDROID_SIGNER:
        raise ValueError("Unexpected Android release signing identity")

    with zipfile.ZipFile(ipa) as archive:
        plists = [item for item in archive.infolist()
                  if re.fullmatch(r"Payload/[^/]+\.app/Info\.plist", item.filename)]
        if len(plists) != 1 or plists[0].file_size > 64 * 1024:
            raise ValueError("Missing unique physical iOS application")
        info = plistlib.loads(archive.read(plists[0]))

    ios_build = str(info.get("CFBundleVersion", ""))
    if (info.get("CFBundleIdentifier") != APP_ID or info.get("CFBundleShortVersionString") != version
            or info.get("XIDBinaryRevision") != revision or info.get("CFBundleSupportedPlatforms") != ["iPhoneOS"]
            or not re.fullmatch(r"[1-9][0-9]*", ios_build)
            or not re.fullmatch(r"[0-9]+(?:\.[0-9]+){1,2}", info.get("MinimumOSVersion", ""))):
        raise ValueError("Unexpected compiled iOS installation metadata")

    android_build = int(package[2])
    if not 59 < android_build <= 2_100_000_000 or int(ios_build) <= 59:
        raise ValueError("Public installers must advance beyond the deployed 1.9.13 build number (59)")
    return {
        "channel": channel,
        "tag": f"{channel}-{android_build}-{ios_build}-{revision[:12]}",
        "repository": repository,
        "revision": revision,
        "version": version,
        "workflowRun": candidate["workflowRun"],
        "workflowAttempt": candidate["workflowAttempt"],
        "android": {
            "package": APP_ID, "versionCode": android_build, "minimumSdk": int(sdk[1]),
            "apk": apk.name, "signerSha256": ANDROID_SIGNER,
        },
        "ios": {
            "bundleIdentifier": APP_ID, "buildNumber": int(ios_build),
            "minimumOS": info["MinimumOSVersion"], "ipa": ipa.name, "signing": "sideload-required",
        },
    }


def check_history(current, pages):
    for release in (item for page in pages for item in page):
        if release.get("draft") or release.get("tag_name") == current["tag"]:
            continue
        assets = {asset["name"] for asset in release.get("assets", [])}
        if not any(name.endswith(("-android-universal.apk", "-ios-unsigned.ipa")) for name in assets):
            continue
        # Both channels encode their actual compiled build numbers in the official tag.
        prior = re.fullmatch(r"(?:stable|nightly)-([1-9][0-9]*)-([1-9][0-9]*)-[0-9a-f]{12}",
                             release.get("tag_name", ""))
        if not prior:
            raise ValueError("Existing installer release needs a verified build-number baseline")
        if (current["android"]["versionCode"] <= int(prior[1])
                or current["ios"]["buildNumber"] <= int(prior[2])):
            raise ValueError("Native build numbers must advance across stable and nightly releases")


if __name__ == "__main__":
    if len(sys.argv) == 4 and sys.argv[1] == "--history":
        check_history(*(json.loads(Path(path).read_text()) for path in sys.argv[2:]))
    else:
        directory, aapt_tool, apksigner_tool, repo, *channel = sys.argv[1:]
        print(json.dumps(inspect(Path(directory), aapt_tool, apksigner_tool, repo, *channel), indent=2))
