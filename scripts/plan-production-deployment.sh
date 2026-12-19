#!/usr/bin/env bash
set -euo pipefail

live="$1"
candidate="$2"
[[ "$live" =~ ^[a-f0-9]{40}$ && "$candidate" =~ ^[a-f0-9]{40}$ ]]
if ! git merge-base --is-ancestor "$live" "$candidate"; then
  printf 'The candidate does not include the live revision. Reconcile the release history first.\n' >&2
  exit 1
fi

runtime_changes="$(git diff --name-only "$live" "$candidate" -- \
  services/api packages/protected-storage deploy/xcenter/photo-runtime.Dockerfile \
  deploy/xcenter/id.xcenter.it.conf deploy/xcenter/id-sample-apps.conf \
  ':(exclude,glob)services/api/**/*.test.mjs' ':(exclude,glob)packages/protected-storage/**/*.test.mjs')"

printf 'Live web revision `%s`\n\nCandidate revision `%s`\n\n' "$live" "$candidate"
if [[ -n "$runtime_changes" ]]; then
  printf 'Stage the web export and API together. The runtime source or infrastructure differs.\n'
else
  printf 'The Git comparison supports web-only staging. Confirm the running API revision on the appliance.\n'
fi
