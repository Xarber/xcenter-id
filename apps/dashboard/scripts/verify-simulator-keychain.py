#!/usr/bin/env python3
"""Check Xcode's simulated entitlements in a packaged X-Center ID .app."""
# SPDX-License-Identifier: AGPL-3.0-only
from pathlib import Path
import plistlib
import re
import subprocess
import sys
import tempfile


def simulated_entitlements(binary):
    # For Simulator, Xcode links an XML plist into each Mach-O slice.
    # Host codesign entitlements are a different security boundary.
    with tempfile.TemporaryDirectory() as tmp:
        archs = subprocess.check_output(["xcrun", "lipo", "-archs", binary], text=True).split()
        if "arm64" not in archs:
            raise ValueError("No Apple Silicon Simulator slice")
        for arch in archs:
            thin = binary
            if len(archs) > 1:
                thin = Path(tmp) / arch
                subprocess.run(["xcrun", "lipo", binary, "-thin", arch, "-output", thin], check=True)
            commands = subprocess.check_output(["xcrun", "otool", "-l", thin], text=True)
            section = re.search(
                r"sectname\s+__entitlements\s+segname\s+__TEXT\s+addr\s+\S+"
                r"\s+size\s+(0x[\da-fA-F]+)\s+offset\s+(\d+)", commands)
            if not section:
                raise ValueError(f"{binary.name} {arch} has no simulated entitlements")
            size = int(section[1], 16)
            if not 0 < size <= 65536:
                raise ValueError("Invalid entitlement size")
            with thin.open("rb") as stream:
                stream.seek(int(section[2]))
                data = stream.read(size)
            if len(data) != size:
                raise ValueError("Truncated simulator entitlements")
            yield arch, plistlib.loads(data.rstrip(b"\0"))


def verify(app):
    primary = "com.xarber.authnjs.dashboard"
    extensions = list((app / "PlugIns").glob("*.appex"))
    if len(extensions) != 1:
        raise ValueError("Expected a single share extension")
    for bundle, expected in ((app, primary), (extensions[0], primary + ".expo-sharing-extension")):
        info = plistlib.loads((bundle / "Info.plist").read_bytes())
        if (info["CFBundleIdentifier"] != expected or info["DTPlatformName"] != "iphonesimulator"
                or (bundle / "embedded.mobileprovision").exists()):
            raise ValueError("Unexpected simulator bundle")
        for arch, values in simulated_entitlements(bundle / info["CFBundleExecutable"]):
            identity = values.get("application-identifier", "")
            if identity != expected and not identity.endswith("." + expected):
                raise ValueError(f"{expected} lacks a matching simulator Keychain identity")
            if values.get("com.apple.security.application-groups") != ["group." + primary]:
                raise ValueError("Simulator share group mismatch")
            print(f"Verified {expected} simulator credentials ({arch})")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Expected one extracted simulator app")
    verify(Path(sys.argv[1]))
