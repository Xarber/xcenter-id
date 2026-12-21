#!/usr/bin/env bash
set -euo pipefail

{ test "$#" -eq 5 || test "$#" -eq 6; } || {
  echo "Usage: $0 NATIVE_RUN NATIVE_SHA SIGNING_RUN SIGNING_SHA VERSION [UPDATE_ONLY_SHA]" >&2
  exit 1
}

NATIVE_RUN="$1"
NATIVE_SHA="$2"
SIGNING_RUN="$3"
SIGNING_SHA="$4"
VERSION="$5"
RELEASE_SHA="${6:-$NATIVE_SHA}"

[[ "$NATIVE_RUN" =~ ^[1-9][0-9]*$ ]]
[[ "$SIGNING_RUN" =~ ^[1-9][0-9]*$ ]]
[[ "$NATIVE_SHA" =~ ^[a-f0-9]{40}$ ]]
[[ "$SIGNING_SHA" =~ ^[a-f0-9]{40}$ ]]
[[ "$RELEASE_SHA" =~ ^[a-f0-9]{40}$ ]]
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]

REPO="Xarber/xcenter-id"

ROOT="$(git rev-parse --show-toplevel)"

umask 077

BASE="$HOME/.local/share/xcenter-id/mobile-update-staging"

mkdir -p "$BASE"

BASE="$(cd "$BASE" && pwd -P)"

WORK="$(mktemp -d "$BASE/github-candidate.XXXXXX")"

echo "Candidate workspace: $WORK"

gh api \
  "repos/$REPO/actions/runs/$NATIVE_RUN" \
  > "$WORK/native-run.json"

gh api \
  "repos/$REPO/actions/runs/$SIGNING_RUN" \
  > "$WORK/signing-run.json"

verify_run() {
  local file="$1"
  local sha="$2"
  local workflow="$3"
  local run="$4"
  local branch="$5"

  jq -e \
    --arg sha "$sha" \
    --arg workflow "$workflow" \
    --arg repo "$REPO" \
    --arg run "$run" \
    --arg branch "$branch" \
    '
      (.id|tostring) == $run and
      .head_sha == $sha and
      .head_branch == $branch and
      .head_repository.full_name == $repo and
      .path == $workflow and
      (.event == "workflow_dispatch" or ($branch == "main" and .event == "push")) and
      .status == "completed" and
      .conclusion == "success"
    ' "$file" >/dev/null
}

SIGNING_WORKFLOW="$(jq -er '.path' "$WORK/signing-run.json")"
NATIVE_WORKFLOW=".github/workflows/native-preview.yml"
BRANCH=testing
VERIFY_STEP="Independently verify native artifacts and exports"
SIGN_STEP="Sign verified mobile candidates"

case "$SIGNING_WORKFLOW" in
  .github/workflows/mobile-update-signing.yml|.github/workflows/desktop-release.yml)
    ;;
  .github/workflows/production-release.yml)
    test "$NATIVE_RUN" = "$SIGNING_RUN"
    test "$NATIVE_SHA" = "$SIGNING_SHA"
    NATIVE_WORKFLOW="$SIGNING_WORKFLOW"
    BRANCH=main
    VERIFY_STEP="Verify native artifacts and workflow provenance"
    SIGN_STEP="Sign the verified native exports"
    ;;
  *)
    echo "Unexpected signing workflow." >&2
    exit 1
    ;;
esac

if [[ "$RELEASE_SHA" != "$NATIVE_SHA" ]]; then
  test "$SIGNING_WORKFLOW" = .github/workflows/mobile-update-signing.yml
  test "$RELEASE_SHA" = "$SIGNING_SHA"
fi

verify_run "$WORK/native-run.json" "$NATIVE_SHA" "$NATIVE_WORKFLOW" "$NATIVE_RUN" "$BRANCH"
verify_run "$WORK/signing-run.json" "$SIGNING_SHA" "$SIGNING_WORKFLOW" "$SIGNING_RUN" "$BRANCH"

NATIVE_ATTEMPT="$(jq -er \
  '.run_attempt|tostring' \
  "$WORK/native-run.json")"

SIGNING_ATTEMPT="$(jq -er \
  '.run_attempt|tostring' \
  "$WORK/signing-run.json")"

# A partial production retry may rebuild only the desktop or candidate.
# Resolve successful producers from the same authenticated workflow run.
if [[ "$BRANCH" == main ]]; then
  gh api --paginate --slurp "repos/$REPO/actions/runs/$SIGNING_RUN/jobs?filter=all&per_page=100" \
    | jq '{jobs: [.[].jobs[]]}' > "$WORK/producer-jobs.json"
  python3 "$ROOT/scripts/release_attempts.py" "$WORK/producer-jobs.json" \
    "$SIGNING_RUN" "$SIGNING_SHA" "$SIGNING_ATTEMPT" signing > "$WORK/attempts.json"
  SIGNING_ATTEMPT="$(jq -er .signing "$WORK/attempts.json")"
  NATIVE_ATTEMPT="$SIGNING_ATTEMPT"
fi

gh api \
  "repos/$REPO/actions/runs/$SIGNING_RUN/attempts/$SIGNING_ATTEMPT/jobs?per_page=100" \
  > "$WORK/signing-jobs.json"

jq -e --arg verify "$VERIFY_STEP" --arg sign "$SIGN_STEP" '
  any(
    .jobs[];
    .status == "completed" and
    .conclusion == "success" and
    any(
      .steps[];
      .name == $verify and
      .conclusion == "success"
    ) and
    any(
      .steps[];
      .name == $sign and
      .conclusion == "success"
    )
  )
' "$WORK/signing-jobs.json" >/dev/null

echo "Protected signing job independently verified."

NAME="X-Center-ID-signed-mobile-$RELEASE_SHA-$SIGNING_RUN-$SIGNING_ATTEMPT"

gh api \
  "repos/$REPO/actions/runs/$SIGNING_RUN/artifacts?per_page=100" \
  > "$WORK/artifacts.json"

jq -e \
  --arg name "$NAME" \
  --arg run "$SIGNING_RUN" \
  --arg sha "$SIGNING_SHA" \
  '
    [
      .artifacts[] |
      select(
        .name == $name and
        .expired == false and
        (.workflow_run.id|tostring) == $run and
        .workflow_run.head_sha == $sha
      )
    ] |
    if length == 1 then .[0] else error("Expected one exact artifact") end
  ' "$WORK/artifacts.json" \
  > "$WORK/artifact.json"

ARTIFACT_ID="$(jq -er '.id' "$WORK/artifact.json")"

DIGEST="$(jq -er '.digest' "$WORK/artifact.json")"

SIZE="$(jq -er '.size_in_bytes' "$WORK/artifact.json")"

[[ "$ARTIFACT_ID" =~ ^[1-9][0-9]*$ ]]
[[ "$DIGEST" =~ ^sha256:[a-f0-9]{64}$ ]]
[[ "$SIZE" =~ ^[1-9][0-9]*$ ]]

test "$SIZE" -le 1090519040

echo "Exact authenticated artifact: $ARTIFACT_ID"
echo "Expected digest: $DIGEST"

gh api \
  "repos/$REPO/actions/artifacts/$ARTIFACT_ID/zip" \
  > "$WORK/candidate.zip"

test "$(wc -c < "$WORK/candidate.zip" | tr -d '[:space:]')" \
  = "$SIZE"

OBSERVED="$(shasum -a 256 \
  "$WORK/candidate.zip" |
  awk '{print $1}')"

test "sha256:$OBSERVED" = "$DIGEST"

echo "GitHub artifact archive digest verified."

python3 "$ROOT/deploy/xcenter/unpack-mobile-candidate.py" \
  "$WORK/candidate.zip" \
  "$WORK/candidate"

if [[ "$BRANCH" == main ]]; then
  jq -e --slurpfile producers "$WORK/attempts.json" --arg attempt "$SIGNING_ATTEMPT" '
    .nativeRuntimeTargets as $targets |
    all($producers[0] | to_entries[] | select(.key != "signing");
      ($targets[.key].workflowAttempt // $attempt) == .value)
  ' "$WORK/candidate/signing-receipt.json" >/dev/null
fi

if [[ "$RELEASE_SHA" != "$NATIVE_SHA" ]]; then
  jq -e --arg baseline "$NATIVE_SHA" --arg revision "$RELEASE_SHA" '
    .updateOnlyReuseAuthorized == true and
    .nativeSourceRevision == $baseline and .revision == $revision
  ' "$WORK/candidate/signing-receipt.json" >/dev/null
fi

node "$ROOT/deploy/xcenter/stage-mobile-update.mjs" \
  "$WORK/candidate" \
  "$WORK/verified" \
  "$ROOT/apps/dashboard/certs/mobile-update-certificate.pem" \
  "$RELEASE_SHA" \
  "$SIGNING_SHA" \
  "$VERSION" \
  "$NATIVE_RUN" \
  "$NATIVE_ATTEMPT" \
  "$SIGNING_RUN" \
  "$SIGNING_ATTEMPT"

echo "Verified original candidate: $WORK/candidate"
echo "Independent staging receipt: $WORK/verified/staging-receipt.json"
echo "Authenticated GitHub provenance: $WORK/artifact.json"
echo "No production activation performed."
