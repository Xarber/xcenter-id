#!/usr/bin/env python3
"""Preserve generated entitlement requests for sideloadable iOS IPAs.

Ad-hoc signing is not device provisioning. The final installer must
replace these signatures with valid developer signatures and profiles.
"""

import argparse
import json
import plistlib
import subprocess
import tempfile
from pathlib import Path

GROUP_KEY = "com.apple.security.application-groups"
EXPECTED_GROUP = "group.com.xarber.authnjs.dashboard"
MAIN_ID = "com.xarber.authnjs.dashboard"
EXTENSION_ID = MAIN_ID + ".expo-sharing-extension"


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def info(bundle):
    return plistlib.loads(
        (bundle / "Info.plist").read_bytes()
    )


def inspect_targets(app):
    require(
        app.is_dir() and app.suffix == ".app",
        "Expected an extracted application bundle."
    )

    main = info(app)

    require(
        main["CFBundleIdentifier"] == MAIN_ID,
        "Unexpected main bundle identifier."
    )

    extensions = sorted(
        (app / "PlugIns").glob("*.appex")
    )

    require(
        len(extensions) == 1,
        "Unexpected extension inventory."
    )

    extension = extensions[0]
    ext = info(extension)

    require(
        ext["CFBundleIdentifier"] == EXTENSION_ID,
        "Unexpected extension bundle identifier."
    )

    require(
        ext.get("NSExtension", {}).get(
            "NSExtensionPointIdentifier"
        ) == "com.apple.share-services",
        "Expected the sharing extension."
    )

    require(
        main.get("ExpoShareIntoAppGroupId")
        == ext.get("AppGroupId")
        == EXPECTED_GROUP,
        "Configured App Groups do not match."
    )

    for bundle in (app, extension):

        require(
            not (
                bundle / "embedded.mobileprovision"
            ).exists(),
            "Refusing to modify a provisioned application."
        )

        executable = bundle / info(bundle)[
            "CFBundleExecutable"
        ]

        require(
            executable.is_file()
            and not executable.is_symlink(),
            "Missing target executable."
        )

    return extension


def generated_from_expo(path):
    config = json.loads(path.read_text())

    main = config["ios"]["entitlements"]

    extensions = config["extra"]["eas"]["build"][
        "experimental"
    ]["ios"]["appExtensions"]

    matches = [
        item for item in extensions
        if item.get("bundleIdentifier") == EXTENSION_ID
        and item.get("targetName")
            == "expo-sharing-extension"
    ]

    require(
        len(matches) == 1,
        "Expo extension entitlement configuration missing."
    )

    print("Entitlement source: Expo introspection")

    return main, matches[0]["entitlements"]


def generated_from_xcode(project, target, bundle_id):
    raw = subprocess.check_output([
        "xcodebuild",
        "-project", str(project),
        "-target", target,
        "-configuration", "Release",
        "-sdk", "iphoneos",
        "-showBuildSettings",
        "-json"
    ])

    settings = json.loads(raw)

    matches = [
        item["buildSettings"]
        for item in settings
        if item.get("target") == target
        and item["buildSettings"].get(
            "PRODUCT_BUNDLE_IDENTIFIER"
        ) == bundle_id
    ]

    require(
        len(matches) == 1,
        "Cannot establish exact Xcode target: " + target
    )

    build = matches[0]

    value = build.get(
        "CODE_SIGN_ENTITLEMENTS", ""
    ).strip('"')

    require(
        bool(value),
        "Target has no generated entitlement file."
    )

    path = (
        Path(build["SRCROOT"]) / value
    ).resolve()

    require(
        path.is_relative_to(project.parent.resolve())
        and path.is_file()
        and path.suffix == ".entitlements",
        "Unexpected entitlement source path."
    )

    print(
        "Generated entitlement source:",
        path.relative_to(project.parent.resolve())
    )

    return plistlib.loads(path.read_bytes())


def validate_entitlements(values):
    require(
        isinstance(values, dict),
        "Entitlements must be a dictionary."
    )

    require(
        values.get(GROUP_KEY) == [EXPECTED_GROUP],
        "Expected exactly the dedicated App Group."
    )

    # Do not invent signing-team identities or
    # substitute unresolved Xcode variables.

    def walk(value):

        if isinstance(value, str):
            require(
                "$(" not in value and "${" not in value,
                "Unresolved entitlement variable."
            )

        elif isinstance(value, list):
            for item in value:
                walk(item)

        elif isinstance(value, dict):
            for item in value.values():
                walk(item)

    walk(values)

    print(
        "Requested entitlement keys:",
        ", ".join(sorted(values))
    )


def embedded_entitlements(bundle):
    result = subprocess.run(
        [
            "/usr/bin/codesign",
            "-d",
            "--entitlements",
            ":-",
            str(bundle)
        ],
        capture_output=True,
        check=True
    )

    return plistlib.loads(result.stdout)


def sign(bundle, entitlements=None):
    command = [
        "/usr/bin/codesign",
        "--force",
        "--sign", "-",
        "--timestamp=none"
    ]

    if entitlements is not None:

        command.extend([
            "--generate-entitlement-der",
            "--entitlements",
            str(entitlements)
        ])

    command.append(str(bundle))

    subprocess.run(command, check=True)


def sign_nested_code(app, extension):
    candidates = []

    for path in app.rglob("*"):

        if path.is_symlink():
            continue

        if path.is_dir():

            if path.suffix in {".app", ".appex", ".xpc"}:

                require(
                    path == extension,
                    "Unexpected nested application target."
                )

            if path.suffix == ".framework":

                candidates.append(path)

            elif path.suffix == ".bundle":

                metadata = path / "Info.plist"

                if metadata.is_file():

                    values = plistlib.loads(
                        metadata.read_bytes()
                    )

                    executable = values.get(
                        "CFBundleExecutable"
                    )

                    if executable:

                        require(
                            (path / executable).is_file(),
                            "Incomplete executable bundle."
                        )

                        candidates.append(path)

        elif path.is_file() and path.suffix == ".dylib":

            candidates.append(path)

    # Sign leaves before their containing bundles.
    # Do not use blanket --deep signing.

    for path in sorted(
        candidates,
        key=lambda item: len(item.parts),
        reverse=True
    ):
        sign(path)

    print(
        "Nested code objects prepared:",
        len(candidates)
    )


def verify(app, extension, main_values, ext_values):

    for label, bundle, expected in [
        ("main", app, main_values),
        ("share-extension", extension, ext_values)
    ]:

        observed = embedded_entitlements(bundle)

        require(
            observed == expected,
            "Embedded entitlement mismatch: " + label
        )

        require(
            observed[GROUP_KEY] == [EXPECTED_GROUP],
            "Embedded App Group mismatch: " + label
        )

        require(
            not (
                bundle / "embedded.mobileprovision"
            ).exists(),
            "Unexpected provisioning profile."
        )

        print(
            "PASS:",
            label,
            "contains exact generated entitlements."
        )

    subprocess.run([
        "/usr/bin/codesign",
        "--verify",
        "--deep",
        "--strict",
        str(app)
    ], check=True)

    print("Ad-hoc signature integrity verified.")
    print("Final developer provisioning still required.")


parser = argparse.ArgumentParser()

parser.add_argument("app", type=Path)

source = parser.add_mutually_exclusive_group(
    required=True
)

source.add_argument(
    "--expo-config",
    type=Path
)

source.add_argument(
    "--project",
    type=Path
)

parser.add_argument("--main-target")

parser.add_argument(
    "--verify-only",
    action="store_true"
)

args = parser.parse_args()

app = args.app.resolve()

extension = inspect_targets(app)

if args.expo_config:

    main_values, ext_values = generated_from_expo(
        args.expo_config
    )

else:

    require(
        bool(args.main_target),
        "Xcode main target required."
    )

    main_values = generated_from_xcode(
        args.project.resolve(),
        args.main_target,
        MAIN_ID
    )

    ext_values = generated_from_xcode(
        args.project.resolve(),
        "expo-sharing-extension",
        EXTENSION_ID
    )

validate_entitlements(main_values)
validate_entitlements(ext_values)

if not args.verify_only:

    with tempfile.TemporaryDirectory(
        prefix="xid-entitlements-"
    ) as directory:

        directory = Path(directory)

        main_file = directory / "main.plist"
        ext_file = directory / "extension.plist"

        main_file.write_bytes(
            plistlib.dumps(main_values)
        )

        ext_file.write_bytes(
            plistlib.dumps(ext_values)
        )

        sign_nested_code(app, extension)

        sign(extension, ext_file)
        sign(app, main_file)

verify(
    app,
    extension,
    main_values,
    ext_values
)
