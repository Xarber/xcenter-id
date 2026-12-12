#!/usr/bin/env bash
set -euo pipefail

directory="$1"
metadata="$directory/distribution.json"
tag="$(jq -er .tag "$metadata")"
revision="$(jq -er .revision "$metadata")"
run="$(jq -er .workflowRun "$metadata")"
version="$(jq -er .version "$metadata")"
[[ "$tag" =~ ^nightly-[1-9][0-9]*-[1-9][0-9]*-[0-9a-f]{12}$ &&
   "$revision" =~ ^[0-9a-f]{40}$ && "$revision" == "$GITHUB_SHA" &&
   "$run" =~ ^[1-9][0-9]*$ && "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
[[ "$(gh api "repos/$GITHUB_REPOSITORY" --jq .visibility)" == public ]]

# Recheck the transport between jobs, then publish from a draft only after every asset has a server digest.
gh api "repos/$GITHUB_REPOSITORY/actions/runs/$run" > "$RUNNER_TEMP/published-run.json"
matrix="$RUNNER_TEMP/nightly-matrix"
mkdir "$matrix"
for file in "$directory"/*; do
  if [[ "${file##*/}" != distribution.json ]]; then mv "$file" "$matrix/"; fi
done
python3 scripts/collect-release-candidate.py --verify "$matrix" \
  "$RUNNER_TEMP/published-run.json" "$GITHUB_REPOSITORY"
load_releases() {
  gh api --paginate --slurp "repos/$GITHUB_REPOSITORY/releases?per_page=100" > "$RUNNER_TEMP/releases.json"
  current="$(jq -cer --arg tag "$tag" '[.[][] | select(.tag_name == $tag)] | first // {}' "$RUNNER_TEMP/releases.json")"
}
load_releases
if [[ "$(jq -r '.draft == false and .prerelease == true' <<< "$current")" == true ]]; then
  echo "This exact nightly is already published." >> "$GITHUB_STEP_SUMMARY"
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
  gh release create "$tag" --draft --prerelease --target "$revision" \
    --title "X-Center ID Nightly $version ($tag)" --notes-file "$RUNNER_TEMP/nightly-notes.md"
  load_releases
fi
id="$(jq -er --arg revision "$revision" '
  select(.draft and .prerelease and .target_commitish == $revision) | .id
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
gh release edit "$tag" --draft=false --prerelease --latest=false
gh release view "$tag" --json isDraft,isPrerelease,url \
  --jq 'select(.isDraft == false and .isPrerelease == true) | .url' >> "$GITHUB_STEP_SUMMARY"
