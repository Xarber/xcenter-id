#!/usr/bin/env bash
set -euo pipefail

directory="$1"
metadata="$directory/distribution.json"
tag="$(jq -er .tag "$metadata")"
channel="$(jq -er .channel "$metadata")"
revision="$(jq -er .revision "$metadata")"
run="$(jq -er .workflowRun "$metadata")"
version="$(jq -er .version "$metadata")"
[[ "$channel" == "$XID_DISTRIBUTION_CHANNEL" &&
   "$tag" =~ ^(stable|nightly)-[1-9][0-9]*-[1-9][0-9]*-[0-9a-f]{12}$ && "$tag" == "$channel-"* &&
   "$revision" =~ ^[0-9a-f]{40}$ && "$revision" == "$GITHUB_SHA" &&
   "$run" =~ ^[1-9][0-9]*$ && "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
[[ "$(gh api "repos/$GITHUB_REPOSITORY" --jq .visibility)" == public ]]
prerelease=true
latest=false
title="X-Center ID Nightly $version ($tag)"
if [[ "$channel" == stable ]]; then
  prerelease=false
  latest=true
  title="X-Center ID $version"
fi

# Recheck the transport between jobs, then publish from a draft only after every asset has a server digest.
gh api "repos/$GITHUB_REPOSITORY/actions/runs/$run" > "$RUNNER_TEMP/published-run.json"
matrix="$RUNNER_TEMP/nightly-matrix"
mkdir "$matrix"
for file in "$directory"/*; do
  if [[ "${file##*/}" != distribution.json ]]; then mv "$file" "$matrix/"; fi
done
python3 scripts/collect-release-candidate.py --verify "$matrix" \
  "$RUNNER_TEMP/published-run.json" "$GITHUB_REPOSITORY"
if [[ "$channel" == stable ]]; then
  issuer='https://id.xcenter.it'
  live="$(curl --fail --silent --show-error --max-time 15 --max-filesize 128 "$issuer/revision.txt")"
  [[ "$live" == "$revision" ]]
  manifest="$RUNNER_TEMP/desktop-live-manifest.json"
  curl --fail --silent --show-error --max-time 15 --max-filesize 1048576 \
    "$issuer/desktop-bundles/current/manifest.json" > "$manifest"
  live_digest="$(sha256sum "$manifest" | cut -d ' ' -f1)"
  [[ "$live_digest" == "$(jq -er .dashboardDigest "$matrix/candidate.json")" ]]
  jq -e --arg version "$version" --arg revision "$revision" '
    .version == $version and .revision == $revision
  ' "$manifest" >/dev/null
fi
load_releases() {
  gh api --paginate --slurp "repos/$GITHUB_REPOSITORY/releases?per_page=100" > "$RUNNER_TEMP/releases.json"
  current="$(jq -cer --arg tag "$tag" '[.[][] | select(.tag_name == $tag)] | first // {}' "$RUNNER_TEMP/releases.json")"
}
load_releases
if [[ "$(jq -r --argjson prerelease "$prerelease" '.draft == false and .prerelease == $prerelease' <<< "$current")" == true ]]; then
  echo "This exact installer release is already published." >> "$GITHUB_STEP_SUMMARY"
  exit 0
fi
python3 scripts/nightly-distribution.py --history "$metadata" "$RUNNER_TEMP/releases.json"

if [[ "$current" == '{}' ]]; then
  previous="$(jq -r '[.[][] | select(.draft == false and (.tag_name | test("^(nightly|stable)-[0-9]+-[0-9]+-[0-9a-f]{12}$")))] | first | .tag_name // ""' "$RUNNER_TEMP/releases.json")"
  range="$revision"
  if [[ -n "$previous" ]]; then
    git merge-base --is-ancestor "$previous" "$revision"
    range="$previous..$revision"
  else
    deployed="2149854c469e783d78cbad09479c7d421c71ba69"
    git merge-base --is-ancestor "$deployed" "$revision"
    range="$deployed..$revision"
  fi
  {
    printf 'Source revision `%s`. Installer matrix from [workflow run %s](https://github.com/%s/actions/runs/%s).\n\n' \
      "$revision" "$run" "$GITHUB_REPOSITORY" "$run"
    printf 'The Android universal APK uses the official release signing identity. The physical-device iOS IPA requires compatible sideload signing. The simulator archive is intended for simulators.\n\n'
    printf '## Changes\n\n'
    git log --no-merges --format='- %s (%h)' "$range"
  } > "$RUNNER_TEMP/nightly-notes.md"
  gh release create "$tag" --draft --prerelease="$prerelease" --target "$revision" \
    --title "$title" --notes-file "$RUNNER_TEMP/nightly-notes.md"
  load_releases
fi
id="$(jq -er --arg revision "$revision" --argjson prerelease "$prerelease" '
  select(.draft and .prerelease == $prerelease and .target_commitish == $revision) | .id
' <<< "$current")"
[[ "$id" =~ ^[1-9][0-9]*$ ]]
mv "$metadata" "$matrix/"

download_assets() {
  gh api --paginate --slurp "repos/$GITHUB_REPOSITORY/releases/$id/assets?per_page=100" \
    | jq -e 'add // []' > "$RUNNER_TEMP/nightly-assets.json"
}

download_assets
for file in "$matrix"/*; do
  name="${file##*/}"
  reported="$(jq -er --arg name "$name" 'first(.[] | select(.name == $name) | .digest) // ""' "$RUNNER_TEMP/nightly-assets.json")"
  if [[ -z "$reported" ]]; then gh release upload "$tag" "$file"; fi
done
download_assets
for file in "$matrix"/*; do
  name="${file##*/}"
  digest="$(sha256sum "$file" | cut -d ' ' -f1)"
  size="$(stat -c '%s' "$file")"
  jq -e --arg name "$name" --arg digest "sha256:$digest" --argjson size "$size" '
    any(.[]; .name == $name and .state == "uploaded" and .digest == $digest and .size == $size)
  ' "$RUNNER_TEMP/nightly-assets.json" >/dev/null
done
count="$(find "$matrix" -maxdepth 1 -type f | wc -l)"
jq -e --argjson n "$count" 'length == $n' "$RUNNER_TEMP/nightly-assets.json" >/dev/null
gh release edit "$tag" --draft=false --prerelease="$prerelease" --latest="$latest"
gh release view "$tag" --json isDraft,isPrerelease,url | jq -er --argjson prerelease "$prerelease" '
  select(.isDraft == false and .isPrerelease == $prerelease) | .url
' >> "$GITHUB_STEP_SUMMARY"
