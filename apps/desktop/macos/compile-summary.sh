#!/bin/bash
# SPDX-License-Identifier: AGPL-3.0-only
set -eu
arch=${1:-$(uname -m)}
case "$arch" in arm64|x86_64) ;; *) echo "Unsupported macOS architecture" >&2; exit 1 ;; esac
cd "$(dirname "$0")"
xcrun swiftc -parse-as-library -target "$arch-apple-macos13.0" \
  ../../dashboard/modules/xid-file-drop/ios/ReleaseSummary.swift release-summary.swift -o "${XID_SUMMARY_OUTPUT:-xid-summary}"
