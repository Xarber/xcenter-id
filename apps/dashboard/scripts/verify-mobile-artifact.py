import os
import re
import sys
import ssl
import json
import hashlib
import pathlib
import plistlib
import zipfile

Path = pathlib.Path

artifact = Path(sys.argv[1]).resolve()
expected = json.loads(Path(sys.argv[2]).read_text())
destination = Path(sys.argv[3]).resolve()

platform = expected["platform"]
runtime = expected["runtimeVersion"]

bind_compiled = sys.argv[4:] == ["--bind-compiled"]

assert len(sys.argv) in (4, 5)
assert len(sys.argv) == 4 or bind_compiled

assert expected["publicationAuthorized"] is False

managed_runtime = expected.get(
    "managedRuntimeVersion", runtime
)

assert re.fullmatch(
    r"[a-f0-9]{40,64}", managed_runtime
)

if bind_compiled:
    assert os.environ.get("GITHUB_ACTIONS") == "true"
    assert expected["workflow"] == "managed"
    assert "embeddedRuntimeVersion" not in expected
else:
    assert expected["runtimeBinding"] == \
        "compiled-expo-fingerprint"


assert re.fullmatch(r"[a-f0-9]{40,64}", runtime)
assert expected["revision"] == os.environ["GITHUB_SHA"]

root = Path(__file__).resolve().parent.parent

certificate = (
    root / "certs/mobile-update-certificate.pem"
).read_bytes()

assert hashlib.sha256(
    certificate
).hexdigest() == expected["certificateSha256"]

config = json.loads(
    (root / "app.json").read_text()
)["expo"]


def digest_file(path):

    digest = hashlib.sha256()

    with path.open("rb") as file:
        while True:
            data = file.read(1024 * 1024)

            if not data:
                break

            digest.update(data)

    return digest.hexdigest()


def one(items, label):

    assert len(items) == 1, (label, items)

    return items[0]


with zipfile.ZipFile(artifact) as archive:

    names = archive.namelist()

    if platform == "ios":

        plist_path = one([
            name for name in names
            if re.fullmatch(
                r"(?:Payload/)?[^/]+\.app/Expo\.plist",
                name
            )
        ], "main application Expo.plist")

        app = plist_path.rsplit("/", 1)[0]

        expo = plistlib.loads(
            archive.read(plist_path)
        )

        info = plistlib.loads(
            archive.read(app + "/Info.plist")
        )

        assert info.get("XIDBinaryRevision") == expected["revision"], (
            "Installed iOS binary revision mismatch"
        )

        assert info["CFBundleIdentifier"] == \
            config["ios"]["bundleIdentifier"]

        assert info["CFBundleShortVersionString"] == \
            config["version"]

        assert str(info["CFBundleVersion"]) == \
            str(config["ios"]["buildNumber"])

        assert expo["EXUpdatesEnabled"] is True

        assert expo["EXUpdatesURL"] == \
            config["updates"]["url"]

        if expected.get("requireManagedRuntime") is True:
            assert expo["EXUpdatesRequestHeaders"] == {"expo-channel-name": "stable"}
            assert expo["EXUpdatesCheckOnLaunch"] == "ERROR_RECOVERY_ONLY"

        metadata = expo["EXUpdatesCodeSigningMetadata"]

        if isinstance(metadata, str):
            metadata = json.loads(metadata)

        assert metadata["keyid"] == "main"
        assert metadata["alg"] == "rsa-v1_5-sha256"

        assert ssl.PEM_cert_to_DER_cert(
            expo["EXUpdatesCodeSigningCertificate"]
        ) == ssl.PEM_cert_to_DER_cert(
            certificate.decode()
        )

        assert not expo.get(
            "EXUpdatesDisableAntiBrickingMeasures",
            False
        )

        configured = expo["EXUpdatesRuntimeVersion"]

        if configured == "file:fingerprint":

            fingerprint_path = one([
                name for name in names
                if name.startswith(app + "/")
                and name.endswith(
                    "/EXUpdates.bundle/fingerprint"
                )
            ], "iOS compiled runtime fingerprint")

            observed = archive.read(
                fingerprint_path
            ).decode().strip()

        else:

            observed = configured

        native_config_verified = True

    elif platform == "android":

        if artifact.suffix == ".apk":
            fingerprint_path = "assets/fingerprint"

        elif artifact.suffix == ".aab":
            fingerprint_path = "base/assets/fingerprint"

        else:
            raise ValueError("Unsupported Android artifact")

        revision_path = (
            "assets/xid-binary-revision.txt"
            if artifact.suffix == ".apk"
            else "base/assets/xid-binary-revision.txt"
        )

        assert names.count(revision_path) == 1

        assert archive.read(
            revision_path
        ).decode().strip() == expected["revision"], (
            "Installed Android binary revision mismatch"
        )

        assert names.count(fingerprint_path) == 1

        observed = archive.read(
            fingerprint_path
        ).decode().strip()

        # Android compiled manifest and OTA certificate
        # validation remain an additional publication gate.
        native_config_verified = False

    else:

        raise ValueError("Unsupported platform")

print("Platform:", platform)
print("Managed runtime:", managed_runtime)
print("Compiled runtime:", observed)

assert re.fullmatch(
    r"[a-f0-9]{40,64}", observed
)

if bind_compiled or expected.get("requireManagedRuntime") is True:
    # Check what actually shipped, independently of the prebuild calculation.
    # Previously released binaries can still be audited with their own receipts.
    assert expected.get("requireManagedRuntime") is True
    assert observed == managed_runtime, (
        "Expo runtime differs from the verified native source fingerprint",
        platform, managed_runtime, observed
    )
    for name in ("xid-file-drop", "xid-protection"):
        assert any(
            entry["path"] == f"modules/{name}/{platform}"
            and re.fullmatch(r"[a-f0-9]{40,64}", entry["hash"])
            for entry in expected["nativeInputs"]
        ), "Missing native module fingerprint for " + name

if not bind_compiled:
    assert observed == runtime, (
        "Compiled artifact runtime changed",
        runtime,
        observed
    )

    assert expected["embeddedRuntimeVersion"] == observed

    assert expected["managedRuntimeMatches"] == (
        managed_runtime == observed
    )

print(
    "Managed fingerprint matches compiled:",
    managed_runtime == observed
)

receipt = {
    **expected,
    "version": config["version"],
    "artifact": artifact.name,
    "artifactSha256": digest_file(artifact),
    "artifactBytes": artifact.stat().st_size,
    "managedRuntimeVersion": managed_runtime,
    "managedRuntimeMatches": managed_runtime == observed,
    "runtimeVersion": observed,
    "runtimeBinding": "compiled-expo-fingerprint",
    "embeddedRuntimeVersion": observed,
    "runtimeVerified": True,
    "nativeConfigVerified": native_config_verified,
    "workflowRun": os.environ["GITHUB_RUN_ID"],
    "workflowAttempt": os.environ["GITHUB_RUN_ATTEMPT"],
    "publicationAuthorized": False
}

with destination.open("x") as file:

    json.dump(receipt, file, indent=2)
    file.write("\n")

print(json.dumps(receipt, indent=2))
