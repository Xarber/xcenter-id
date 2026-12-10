#!/usr/bin/env python3
"""Inspect final signed app and share extension App Group access.

Usage:
    python3 audit-ios-share-signing.py /path/to/signed.app

This script never changes a signature or provisioning profile.
"""

import plistlib
import subprocess
import sys
from pathlib import Path

GROUP_KEY = "com.apple.security.application-groups"

def inspect_entitlements(bundle):
    result = subprocess.run(
        [
            "/usr/bin/codesign",
            "-d",
            "--entitlements",
            ":-",
            str(bundle)
        ],
        capture_output=True
    )

    if result.returncode or not result.stdout:
        return None

    try:
        return plistlib.loads(result.stdout)
    except Exception:
        return None

def inspect_profile(bundle):
    path=bundle/"embedded.mobileprovision"

    if not path.is_file():
        return None

    result=subprocess.run(
        [
            "/usr/bin/security",
            "cms",
            "-D",
            "-i",
            str(path)
        ],
        capture_output=True
    )

    if result.returncode:
        return None

    try:
        return plistlib.loads(
            result.stdout
        ).get("Entitlements",{})
    except Exception:
        return None

def groups(entitlements):
    if entitlements is None:
        return set()

    values=entitlements.get(GROUP_KEY,[])

    if not isinstance(values,list):
        return set()

    return {
        item for item in values
        if isinstance(item,str)
    }

def describe(bundle,configured):
    signed=inspect_entitlements(bundle)
    profile=inspect_profile(bundle)

    signed_groups=groups(signed)
    profile_groups=groups(profile)

    print("Bundle:",bundle.name)
    print("Configured group:",configured or "MISSING")

    print(
        "Signed groups:",
        ", ".join(sorted(signed_groups)) or "NONE"
    )

    print(
        "Provisioned groups:",
        ", ".join(sorted(profile_groups))
        if profile is not None
        else "PROFILE NOT AVAILABLE"
    )

    if signed is None:
        print("Signature entitlements unavailable.")

    if configured:
        print(
            "Configured group in signature:",
            configured in signed_groups
        )

        if profile is not None:
            print(
                "Configured group in profile:",
                configured in profile_groups
            )

    return (
        signed_groups,
        profile_groups,
        signed is not None,
        profile is not None
    )

if len(sys.argv)!=2:
    raise SystemExit(
        "Supply an extracted final signed .app directory."
    )

app=Path(sys.argv[1]).expanduser().resolve()

if not app.is_dir() or app.suffix!=".app":
    raise SystemExit("Expected a signed .app directory.")

info=plistlib.loads(
    (app/"Info.plist").read_bytes()
)

main_group=info.get(
    "ExpoShareIntoAppGroupId"
)

(
    main_signed,
    main_profile,
    main_signature_available,
    main_profile_available
)=describe(app,main_group)

print()

found=False
all_valid=True
all_profiles_available=main_profile_available

for extension in sorted(
    (app/"PlugIns").glob("*.appex")
):
    extension_info=plistlib.loads(
        (extension/"Info.plist").read_bytes()
    )

    extension_config=extension_info.get(
        "NSExtension",{}
    )

    if extension_config.get(
        "NSExtensionPointIdentifier"
    )!="com.apple.share-services":
        continue

    found=True

    extension_group=extension_info.get(
        "AppGroupId"
    )

    (
        extension_signed,
        extension_profile,
        extension_signature_available,
        extension_profile_available
    )=describe(extension,extension_group)

    all_profiles_available=(
        all_profiles_available and
        extension_profile_available
    )

    common=main_signed&extension_signed

    print(
        "Common signed App Groups:",
        ", ".join(sorted(common)) or "NONE"
    )

    matches=bool(
        main_group and
        main_group==extension_group and
        main_group in common and
        main_signature_available and
        extension_signature_available
    )

    profiles_match=bool(
        main_group and
        main_profile_available and
        extension_profile_available and
        main_group in main_profile and
        main_group in extension_profile
    )

    print(
        "Configured group in both provisioning profiles:",
        profiles_match
    )

    if main_profile_available and extension_profile_available:
        if not profiles_match:
            all_valid=False

            print(
                "BLOCKER: the configured group is not "
                "authorized by both provisioning profiles."
            )
    else:
        print(
            "INCOMPLETE: both provisioning profiles are "
            "required for complete sideload validation."
        )

    all_valid=all_valid and matches

    print(
        "Configured shared group present in both signatures:",
        matches
    )

    if not matches:
        print(
            "BLOCKER: the final signed app and share extension "
            "do not have matching configured App Group entitlements."
        )
    else:
        print(
            "Static entitlement check passed. "
            "Actual shared-container access still requires device testing."
        )

    print()

if not found:
    print("BLOCKER: no share extension found.")
    sys.exit(2)

if not all_valid:
    print("RESULT: incompatible or unavailable App Group signing.")
    sys.exit(2)

if not all_profiles_available:
    print("RESULT: signature check passed; provisioning unverified.")
    sys.exit(3)

print(
    "RESULT: configured group present in both signatures "
    "and both provisioning profiles."
)

print(
    "Installed-device shared-container access "
    "must still be verified."
)

sys.exit(0)
