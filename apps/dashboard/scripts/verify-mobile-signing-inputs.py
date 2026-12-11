import os
import re
import sys
import json
import base64
import hashlib
import pathlib
import tempfile
import subprocess
import xml.etree.ElementTree as ET

Path = pathlib.Path

incoming = Path(sys.argv[1]).resolve()

run = json.loads(
    Path(sys.argv[2]).read_text()
)

jobs = json.loads(
    Path(sys.argv[3]).read_text()
)

destination = Path(sys.argv[4]).resolve()

revision = os.environ["XID_NATIVE_SOURCE_REVISION"]

signing_revision = os.environ["GITHUB_SHA"]

assert re.fullmatch(
    r"[a-f0-9]{40}", signing_revision
)
repository = os.environ["GITHUB_REPOSITORY"]

assert re.fullmatch(r"[a-f0-9]{40}", revision)

assert run["head_sha"] == revision
assert run["head_branch"] == "testing"
assert run["head_repository"]["full_name"] == repository
assert run["event"] == "workflow_dispatch"
assert run["status"] == "completed"
assert run["conclusion"] == "success"
assert run["path"] == ".github/workflows/native-preview.yml"

expected_jobs = {
    "ios (device)",
    "ios (simulator)",
    "android (apk)",
    "android (aab)"
}

assert len(jobs["jobs"]) == 4

assert {
    job["name"] for job in jobs["jobs"]
} == expected_jobs

assert all(
    job["conclusion"] == "success"
    and job["status"] == "completed"
    for job in jobs["jobs"]
)

dashboard = Path(__file__).resolve().parent.parent

repo = dashboard.parent.parent

config = json.loads(
    (dashboard / "app.json").read_text()
)["expo"]

certificate = (
    dashboard / "certs/mobile-update-certificate.pem"
).read_bytes()

certificate_hash = hashlib.sha256(
    certificate
).hexdigest()

version = config["version"]

assert not any(
    p.is_symlink() for p in incoming.rglob("*")
)

def digest(path):

    h = hashlib.sha256()

    with path.open("rb") as file:
        while True:
            data = file.read(1024 * 1024)

            if not data:
                break

            h.update(data)

    return h.hexdigest()


def read_json(path):

    assert path.is_file()
    assert path.stat().st_size <= 4 * 1024 * 1024

    return json.loads(path.read_text())


def verify_build(platform, target, artifact_name):

    folder = incoming / (
        f"authnjs-{platform}-{target}-{revision}"
    )

    receipt_path = folder / "mobile-runtime-receipt.json"

    receipt = read_json(receipt_path)

    assert receipt["format"] == 1
    assert receipt["platform"] == platform
    assert receipt["revision"] == revision
    assert receipt["version"] == version
    assert receipt["artifact"] == artifact_name
    assert receipt["runtimeVerified"] is True

    assert receipt["runtimeBinding"] == \
        "compiled-expo-fingerprint"

    assert re.fullmatch(
        r"[a-f0-9]{40,64}",
        receipt["managedRuntimeVersion"]
    )

    assert receipt["managedRuntimeMatches"] == (
        receipt["managedRuntimeVersion"] ==
        receipt["runtimeVersion"]
    )
    assert receipt["publicationAuthorized"] is False

    assert receipt["runtimeVersion"] == \
        receipt["embeddedRuntimeVersion"]

    assert str(receipt["workflowRun"]) == str(run["id"])

    assert str(receipt["workflowAttempt"]) == \
        str(run["run_attempt"])

    assert receipt["certificateSha256"] == certificate_hash

    artifact = folder / artifact_name

    assert artifact.is_file()

    assert artifact.stat().st_size == \
        receipt["artifactBytes"]

    assert digest(artifact) == receipt["artifactSha256"]

    # Independently inspect the compiled artifact again,
    # using the actual original build's provenance.

    env = {
        **os.environ,
        "GITHUB_SHA": revision,
        "GITHUB_RUN_ID": str(run["id"]),
        "GITHUB_RUN_ATTEMPT": str(run["run_attempt"])
    }

    with tempfile.TemporaryDirectory() as temporary:

        repeated = Path(temporary) / "receipt.json"

        subprocess.run(
            [
                sys.executable,
                str(dashboard / "scripts/verify-mobile-artifact.py"),
                str(artifact),
                str(receipt_path),
                str(repeated)
            ],
            env=env,
            check=True
        )

        assert read_json(repeated) == receipt

    if platform == "ios":
        assert receipt["nativeConfigVerified"] is True

    return receipt, artifact


ios, ipa = verify_build(
    "ios",
    "device",
    f"AuthNJS-v{version}-ios-unsigned.ipa"
)

simulator, _ = verify_build(
    "ios",
    "simulator",
    f"AuthNJS-v{version}-ios-simulator.app.zip"
)

android, apk = verify_build(
    "android",
    "apk",
    f"AuthNJS-v{version}-android-universal.apk"
)

aab, _ = verify_build(
    "android",
    "aab",
    f"AuthNJS-v{version}-android.aab"
)

# Simulator and device builds may have different
# compiled Expo runtime fingerprints. The same applies
# to APK and AAB builds.
#
# Never infer compatibility from the platform alone.
# Current signed candidates use the exact device and APK
# builds that also supplied their matching exports.

native_runtime_targets = {}

for target, receipt, signing_runtime in [
    ("ios-device", ios, ios["runtimeVersion"]),
    ("ios-simulator", simulator, ios["runtimeVersion"]),
    ("android-apk", android, android["runtimeVersion"]),
    ("android-aab", aab, android["runtimeVersion"])
]:
    native_runtime_targets[target] = {
        "runtimeVersion": receipt["runtimeVersion"],
        "managedRuntimeVersion": receipt["managedRuntimeVersion"],
        "artifactSha256": receipt["artifactSha256"],
        "matchesCandidateRuntime":
            receipt["runtimeVersion"] == signing_runtime
    }

print(json.dumps(native_runtime_targets, indent=2))


print("All four compiled runtime receipts independently verified.")

print("=== VERIFY ANDROID APK SIGNING CERTIFICATE ===")

sdk = Path(
    os.environ["ANDROID_HOME"]
)

signers = list(
    sdk.glob("build-tools/*/apksigner")
)

assert signers

signer = sorted(signers)[-1]

signature = subprocess.check_output(
    [
        str(signer),
        "verify",
        "--verbose",
        "--print-certs",
        str(apk)
    ],
    text=True
)

expected_apk_certificate = (
    "85b2683b006bd96b629cb62b9c2110653"
    "e3c0fdee5e5b7282a1de5e352d4ff44"
)

observed = subprocess.check_output(
    [
        "awk",
        "-f",
        str(repo / "scripts/apk-certificate.awk")
    ],
    input=signature,
    text=True
).splitlines()

assert sorted(set(observed)) == [
    expected_apk_certificate
]

print("Android APK release signature verified.")

print("=== VERIFY COMPILED ANDROID OTA CONFIGURATION ===")

analyzers = list(
    sdk.glob("cmdline-tools/*/bin/apkanalyzer")
)

assert analyzers

latest = sdk / "cmdline-tools/latest/bin/apkanalyzer"

analyzer = latest if latest.is_file() else sorted(analyzers)[-1]

xml = subprocess.check_output(
    [str(analyzer), "manifest", "print", str(apk)],
    text=True
)

manifest = ET.fromstring(xml)

namespace = "{http://schemas.android.com/apk/res/android}"

assert manifest.attrib["package"] == \
    config["android"]["package"]

application = manifest.find("application")

assert application is not None

metadata = {}

for item in application.findall("meta-data"):

    name = item.get(namespace + "name")

    if not name or not name.startswith("expo.modules.updates."):
        continue

    assert name not in metadata

    metadata[name] = item.get(namespace + "value")


def android_value(name, default=None):

    value = metadata.get(
        "expo.modules.updates." + name,
        default
    )

    if value and value.startswith("@string/"):

        resource = value.removeprefix("@string/")

        assert re.fullmatch(
            r"[A-Za-z0-9_]+",
            resource
        )

        value = subprocess.check_output(
            [
                str(analyzer),
                "resources",
                "value",
                "--config", "default",
                "--name", resource,
                "--type", "string",
                str(apk)
            ],
            text=True
        ).strip()

    return value


assert android_value("ENABLED") == "true"

assert android_value("EXPO_UPDATE_URL") == \
    config["updates"]["url"]

assert android_value("EXPO_RUNTIME_VERSION") in {
    "file:fingerprint",
    android["runtimeVersion"]
}

assert android_value(
    "DISABLE_ANTI_BRICKING_MEASURES",
    "false"
) == "false"

assert android_value(
    "HAS_EMBEDDED_UPDATE",
    "true"
) == "true"

assert android_value(
    "CODE_SIGNING_ALLOW_UNSIGNED_MANIFESTS",
    "false"
) == "false"

signing_metadata = json.loads(
    android_value("CODE_SIGNING_METADATA")
)

assert signing_metadata["keyid"] == "main"

assert signing_metadata["alg"] == "rsa-v1_5-sha256"


def certificate_der(text):

    text = text.replace("\\n", "\n")

    match = re.fullmatch(
        r"\s*-----BEGIN CERTIFICATE-----\s*(.*?)\s*-----END CERTIFICATE-----\s*",
        text,
        re.DOTALL
    )

    assert match is not None

    encoded = re.sub(
        r"\s+", "", match.group(1)
    )

    return base64.b64decode(
        encoded,
        validate=True
    )


assert certificate_der(
    android_value("CODE_SIGNING_CERTIFICATE")
) == certificate_der(
    certificate.decode()
)

print("Compiled Android OTA trust verified.")

print("=== VERIFY EXACT UNSIGNED EXPORT INVENTORIES ===")

verified = {}

for platform, build in [
    ("ios", ios),
    ("android", android)
]:

    folder = incoming / (
        f"authnjs-mobile-export-{platform}-{revision}"
    )

    export = folder / "mobile-export"

    receipt = read_json(
        folder / "mobile-export-receipt.json"
    )

    for key, value in build.items():
        assert receipt[key] == value, key

    expected = {}

    total = 0

    for item in receipt["exportFiles"]:

        name = item["path"]

        assert all(
            re.fullmatch(r"[A-Za-z0-9._@-]+", part)
            and part not in {".", ".."}
            for part in name.split("/")
        )

        assert name not in expected

        path = export / name

        assert path.is_file()
        assert path.stat().st_size == item["size"]
        assert item["size"] <= 128 * 1024 * 1024
        assert digest(path) == item["sha256"]

        total += item["size"]

        expected[name] = item

    observed = {
        str(path.relative_to(export))
        for path in export.rglob("*")
        if path.is_file()
    }

    assert observed == set(expected)

    assert len(expected) <= 4096
    assert total <= 512 * 1024 * 1024
    assert total == receipt["exportBytes"]

    client = read_json(export / "expo-client.json")

    assert client["version"] == version

    assert client["updates"]["url"] == \
        config["updates"]["url"]

    assert "codeSigningCertificate" not in client["updates"]
    assert "codeSigningMetadata" not in client["updates"]

    assert client["runtimeVersion"] == {
        "policy": "fingerprint"
    }

    assert client["ios"]["bundleIdentifier"] == \
        config["ios"]["bundleIdentifier"]

    assert client["android"]["package"] == \
        config["android"]["package"]

    verified[platform] = {
        "runtimeVersion": build["runtimeVersion"],
        "artifactSha256": build["artifactSha256"],
        "exportFiles": receipt["exportFiles"],
        "exportBytes": total
    }

    print(
        platform,
        "verified export files:", len(expected),
        "runtime:", build["runtimeVersion"]
    )

result = {
    "format": 1,
    "revision": revision,
    "signingRevision": signing_revision,
    "version": version,
    "sourceRun": str(run["id"]),
    "sourceAttempt": str(run["run_attempt"]),
    "certificateSha256": certificate_hash,
    "platforms": verified,
    "nativeRuntimeTargets": native_runtime_targets,
    "nativeInputsVerified": True,
    "updateOnlyReuseAuthorized": False,
    "productionDeploymentAuthorized": False
}

with destination.open("x") as file:

    json.dump(result, file, indent=2)
    file.write("\n")

print("Mobile signing inputs independently verified.")
