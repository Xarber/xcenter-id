#!/bin/bash
# SPDX-License-Identifier: AGPL-3.0-only
# Apple cctools consumes every argument after -verify_arch as a CPU name.
set -euo pipefail
[[ $# == 2 && -f "$1" && -s "$1" ]] || {
  echo "Expected a compiled Apple executable and its target architecture." >&2
  exit 1
}
case "$2" in
  arm64|x86_64) ;;
  *) echo "Unsupported Apple release architecture." >&2; exit 1 ;;
esac
xcrun lipo "$1" -verify_arch "$2"
