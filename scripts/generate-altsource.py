"""Generate AltStore Classic metadata for a verified X-Center ID IPA."""

import argparse
import hashlib
import json
import plistlib
import re
from datetime import date
from pathlib import Path
from urllib.parse import urlencode, urlsplit
from zipfile import ZipFile


def permanent_https(value):
    url = urlsplit(value)
    if url.scheme != "https" or not url.hostname or url.username or url.password or url.query or url.fragment:
        raise ValueError("A permanent HTTPS asset URL is required.")
    return url


def generate(ipa, release):
    if release["state"] != "Verified" or not re.fullmatch(r"[0-9a-f]{40}", release["commit"]):
        raise ValueError("Release validation and full source commit are required.")
    channel_names = {"stable": "", "beta": " Beta", "nightly": " Nightly"}
    if release["channel"] not in channel_names:
        raise ValueError("Choose a stable, beta or nightly release receipt.")
    url = permanent_https(release["downloadURL"])
    if not url.path.endswith(".ipa") or "/actions/" in url.path:
        raise ValueError("A permanent HTTPS IPA URL is required.")
    date.fromisoformat(release["date"])
    with ipa.open("rb") as file:
        if hashlib.file_digest(file, "sha256").hexdigest() != release["sha256"]:
            raise ValueError("IPA checksum does not match the release receipt.")
    with ZipFile(ipa) as archive:
        manifests = [member for member in archive.infolist()
                     if re.fullmatch(r"Payload/[^/]+\.app/Info\.plist", member.filename)]
        if len(manifests) != 1 or manifests[0].file_size > 64 * 1024:
            raise ValueError("Expected one device app in the IPA.")
        with archive.open(manifests[0]) as file:
            app = plistlib.load(file)
    bundle = app["CFBundleIdentifier"]
    if bundle != "com.xarber.authnjs.dashboard" or app.get("CFBundleSupportedPlatforms") != ["iPhoneOS"]:
        raise ValueError("IPA platform or bundle identity does not match X-Center ID.")
    if app.get("XIDBinaryRevision") != release["commit"]:
        raise ValueError("IPA source does not match the release receipt.")
    if app["CFBundleShortVersionString"] != release["version"] or app["CFBundleVersion"] != release["buildVersion"]:
        raise ValueError("IPA version or build does not match the receipt.")
    permissions = release["entitlements"]
    if not isinstance(permissions, list) or any(not isinstance(key, str) for key in permissions):
        raise ValueError("A validated entitlement list is required.")
    if not release["notes"].strip():
        raise ValueError("Release notes are required.")
    icon = "https://id.xcenter.it/assets/branding/xcenter-id-512.png"
    name = "X-Center ID" + channel_names[release["channel"]]
    screenshots = release.get("screenshots", [])
    if not isinstance(screenshots, list) or len(screenshots) > 10:
        raise ValueError("Expected a bounded list of verified iOS screenshot URLs.")
    for screenshot in screenshots:
        permanent_https(screenshot)
    return {
        "name": name,
        "website": "https://id.xcenter.it",
        "iconURL": icon,
        "tintColor": "#526DFF",
        "apps": [{
            "name": "X-Center ID",
            "bundleIdentifier": bundle,
            "developerName": "Xarber",
            "iconURL": icon,
            "localizedDescription": "Manage your X-Center account, passkeys, app permissions, files and mail.",
            "category": "utilities",
            **({"screenshots": screenshots} if screenshots else {}),
            "appPermissions": {
                "entitlements": permissions,
                "privacy": {key: value for key, value in app.items() if key.endswith("UsageDescription")},
            },
            "versions": [{
                "version": app["CFBundleShortVersionString"],
                "buildVersion": app["CFBundleVersion"],
                "minOSVersion": app["MinimumOSVersion"],
                "date": release["date"],
                "downloadURL": release["downloadURL"],
                "localizedDescription": release["notes"],
                "size": ipa.stat().st_size,
            }],
        }],
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("ipa", type=Path)
    parser.add_argument("receipt", type=Path)
    parser.add_argument("--add-link", metavar="SOURCE_URL",
                        help="Print the Add to AltStore Classic link for the hosted source")
    args = parser.parse_args()
    source = generate(args.ipa, json.loads(args.receipt.read_text()))
    if args.add_link:
        permanent_https(args.add_link)
        print("altstore://source?" + urlencode({"url": args.add_link}))
    else:
        print(json.dumps(source, indent=2))
