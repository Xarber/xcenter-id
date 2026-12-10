#!/usr/bin/env python3
"""Align share configuration in a staging .app before final signing.

The intended group must be explicitly supplied and provisioned
for both targets. This tool does not sign applications, modify
entitlements, grant sandbox access, or install anything.
"""

import argparse
import os
import plistlib
import re
import subprocess
import tempfile

from pathlib import Path

GROUP_KEY="com.apple.security.application-groups"

ORIGINAL_GROUP="group.com.xarber.authnjs.dashboard"


def load_plist(path):
    if not path.is_file() or path.is_symlink():
        raise ValueError("Required plist is unavailable: "+path.name)

    data=plistlib.loads(path.read_bytes())

    if not isinstance(data,dict):
        raise ValueError("Invalid plist: "+path.name)

    return data


def load_profile(bundle):
    profile=bundle/"embedded.mobileprovision"

    if not profile.is_file() or profile.is_symlink():
        raise ValueError(
            "Provisioning profile unavailable for "+bundle.name
        )

    result=subprocess.run(
        [
            "/usr/bin/security","cms","-D",
            "-i",str(profile)
        ],
        capture_output=True,
        check=True
    )

    data=plistlib.loads(result.stdout)

    return data.get("Entitlements",{})


def validate_group(group):
    if not re.fullmatch(
        r"group\.[A-Za-z0-9][A-Za-z0-9.-]{1,199}",
        group
    ):
        raise ValueError("Invalid App Group identifier.")

    # Never choose a generic SideStore, AltStore or
    # LiveContainer group as private attachment storage.
    if not (
        group==ORIGINAL_GROUP or
        group.startswith(ORIGINAL_GROUP+".")
    ):
        raise ValueError(
            "Supply a dedicated X-Center ID App Group, "
            "not a shared sideload-manager container."
        )


def validate_profile(profile,bundle_id,group):
    groups=profile.get(GROUP_KEY,[])

    if not isinstance(groups,list) or group not in groups:
        raise ValueError(
            "The requested group is not explicitly "
            "provisioned for "+bundle_id
        )

    app_id=profile.get("application-identifier","")

    if (
        not isinstance(app_id,str) or
        not app_id.endswith("."+bundle_id)
    ):
        raise ValueError(
            "Provisioning profile does not match "+bundle_id
        )

    team=profile.get("com.apple.developer.team-identifier")

    if not isinstance(team,str) or not team:
        raise ValueError(
            "Provisioned team is unavailable for "+bundle_id
        )

    return team


def prepare(app,group,profile_loader=load_profile):
    validate_group(group)

    if not app.is_dir() or app.suffix!=".app":
        raise ValueError("Expected an extracted staging .app.")

    main_path=app/"Info.plist"
    main=load_plist(main_path)

    if main.get("ExpoShareIntoAppGroupId") is None:
        raise ValueError(
            "Main app does not contain Expo Sharing configuration."
        )

    extensions=[]

    for extension in sorted((app/"PlugIns").glob("*.appex")):
        path=extension/"Info.plist"
        info=load_plist(path)

        if info.get("NSExtension",{}).get(
            "NSExtensionPointIdentifier"
        )=="com.apple.share-services":
            extensions.append((extension,path,info))

    if len(extensions)!=1:
        raise ValueError("Expected exactly one share extension.")

    extension,path,info=extensions[0]

    if info.get("AppGroupId") is None:
        raise ValueError("Missing extension App Group configuration.")

    main_id=main.get("CFBundleIdentifier")
    extension_id=info.get("CFBundleIdentifier")

    if (
        not isinstance(main_id,str) or
        not isinstance(extension_id,str) or
        not extension_id.startswith(main_id+".")
    ):
        raise ValueError(
            "Share extension bundle identity does not match its app."
        )

    main_team=validate_profile(
        profile_loader(app),main_id,group
    )

    extension_team=validate_profile(
        profile_loader(extension),extension_id,group
    )

    if main_team!=extension_team:
        raise ValueError("App and share extension teams differ.")

    main["ExpoShareIntoAppGroupId"]=group
    info["AppGroupId"]=group

    # No disk changes occur before both profiles have
    # passed the dedicated-group validation.
    return [
        (main_path,main),
        (path,info)
    ]


def write_plist(path,data):
    original=path.read_bytes()

    format=(
        plistlib.FMT_BINARY
        if original.startswith(b"bplist00")
        else plistlib.FMT_XML
    )

    mode=path.stat().st_mode&0o777

    fd,name=tempfile.mkstemp(
        prefix=".xid-share.",
        dir=path.parent
    )

    temporary=Path(name)

    try:
        with os.fdopen(fd,"wb") as file:
            plistlib.dump(data,file,fmt=format)
            os.fchmod(file.fileno(),mode)
            file.flush()
            os.fsync(file.fileno())

        os.replace(temporary,path)
    finally:
        if temporary.exists():
            temporary.unlink()


def main():
    parser=argparse.ArgumentParser(description=__doc__)

    parser.add_argument("app",type=Path)
    parser.add_argument("--group",required=True)

    parser.add_argument(
        "--apply-before-signing",
        action="store_true",
        help="Modify staging plists; requires final re-signing."
    )

    args=parser.parse_args()

    try:
        changes=prepare(
            args.app.expanduser().resolve(),
            args.group
        )
    except (
        ValueError,
        OSError,
        subprocess.CalledProcessError,
        plistlib.InvalidFileException
    ) as error:
        parser.exit(2,str(error)+"\n")

    print("Both provisioning profiles authorize the dedicated group.")

    if not args.apply_before_signing:
        print("Read-only validation passed. No files modified.")
        return

    originals={
        path:path.read_bytes()
        for path,_ in changes
    }

    try:
        for path,data in changes:
            write_plist(path,data)

            print("Updated:",path.parent.name)

    except BaseException:
        # Restore the original plist bytes if either
        # configuration write fails.
        for path,content in originals.items():
            path.write_bytes(content)

        raise

    print("App Group configuration aligned.")
    print("Final re-signing of both targets is required.")
    print("Run audit-ios-share-signing.py after final signing.")


if __name__=="__main__":
    main()
