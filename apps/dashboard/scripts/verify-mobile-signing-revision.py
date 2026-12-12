import os
import re
import subprocess

source = os.environ["XID_NATIVE_SOURCE_REVISION"]
signing = os.environ["GITHUB_SHA"]

for value in [source, signing]:
    assert re.fullmatch(r"[a-f0-9]{40}", value)

assert subprocess.check_output(
    ["git", "rev-parse", "HEAD"],
    text=True
).strip() == signing

subprocess.run(
    [
        "git", "merge-base",
        "--is-ancestor", source, signing
    ],
    check=True
)

# This is not a native compatibility override.
# Only these non-application files may differ.

allowed = {
    ".github/workflows/mobile-update-signing.yml",
    "apps/dashboard/scripts/prepare-mobile-update-only.mjs",
    "deploy/xcenter/production-cutover.sh",
    "deploy/xcenter/production-cutover.test.py",
    ".github/workflows/nightly-distribution.yml",
    ".github/workflows/production-preflight.yml",
    ".github/workflows/uads-quality.yml",
    "apps/dashboard/scripts/sign-ci-mobile.mjs",
    "apps/dashboard/scripts/verify-mobile-signing-inputs.py",
    "apps/dashboard/scripts/verify_android_ota.py",
    "apps/dashboard/scripts/verify-mobile-signing-revision.py",
    "deploy/xcenter/id.xcenter.it.conf",
    "deploy/xcenter/stage-mobile-update.mjs",
    "deploy/xcenter/activate-mobile-update.mjs",
    ".github/workflows/desktop-release.yml",
    "deploy/xcenter/activate-mobile-update-cli.mjs",
    "deploy/xcenter/fetch-mobile-candidate.sh",
    "deploy/xcenter/unpack-mobile-candidate.py",
    "deploy/xcenter/stage-mobile-update.test.mjs",
    "docs/ACTIVE_TASKS.md",
    "docs/operations/XCENTER_ID_PRODUCTION.md",
    "scripts/plan-production-deployment.sh",
}

raw = subprocess.check_output(
    [
        "git", "diff",
        "--no-renames",
        "--name-only", "-z",
        source, signing
    ]
)

changed = {
    path.decode("utf-8")
    for path in raw.split(b"\0")
    if path
}

update_only = os.environ.get("XID_MOBILE_UPDATE_ONLY") == "true"

def dashboard_source(path):
    if not re.fullmatch(r"apps/dashboard/src/[A-Za-z0-9_./-]+\.(tsx?|jsx?|mjs|css)", path):
        return False
    entry = subprocess.check_output(
        ["git", "ls-tree", signing, "--", path], text=True
    )
    return not entry or entry.startswith("100644 blob ")

source_changes = changed - allowed
if update_only:
    assert source_changes and all(dashboard_source(path) for path in source_changes), (
        "Update-only signing requires only dashboard source changes",
        sorted(source_changes)
    )
    print("Approved dashboard source-only changes:", len(source_changes))
else:
    assert not source_changes, (
        "Native artifact reuse refused",
        sorted(source_changes)
    )


print("Native source revision:", source)
print("Signing workflow revision:", signing)

for path in sorted(changed & allowed):
    print("Approved infrastructure difference:", path)

if not update_only:
    print("Native application and export sources unchanged.")
