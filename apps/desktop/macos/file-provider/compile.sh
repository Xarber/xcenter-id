#!/bin/bash
# SPDX-License-Identifier: AGPL-3.0-only
set -euo pipefail

src="$(cd "$(dirname "$0")" && pwd)"
dest="$1"
arch="$2"
case "$arch" in arm64|x86_64) ;; *) exit 2 ;; esac
extension="$dest/XIDFileProvider.appex/Contents"
install -d "$extension/MacOS"
cp "$src/Info.plist" "$extension/Info.plist"
control_info="$dest/control-info.plist"
/usr/bin/plutil -create xml1 "$control_info"
/usr/bin/plutil -insert CFBundleIdentifier -string it.xcenter.id.desktop.FileProviderControl "$control_info"
if [[ -n "${XID_FILE_PROVIDER_GROUP:-}" ]]; then
  /usr/bin/plutil -insert XIDFileProviderGroup -string "$XID_FILE_PROVIDER_GROUP" "$extension/Info.plist"
  /usr/bin/plutil -insert NSExtension.NSExtensionFileProviderDocumentGroup -string "$XID_FILE_PROVIDER_GROUP" "$extension/Info.plist"
  /usr/bin/plutil -insert XIDFileProviderGroup -string "$XID_FILE_PROVIDER_GROUP" "$control_info"
fi
sdk="$(xcrun --sdk macosx --show-sdk-path)"
xcrun swiftc -swift-version 6 -parse-as-library -target "$arch-apple-macosx13.0" -sdk "$sdk" \
  -application-extension -Xlinker -e -Xlinker _NSExtensionMain \
  "$src/Provider.swift" -o "$extension/MacOS/XIDFileProvider"
xcrun swiftc -swift-version 6 -parse-as-library -target "$arch-apple-macosx13.0" -sdk "$sdk" \
  -Xlinker -sectcreate -Xlinker __TEXT -Xlinker __info_plist -Xlinker "$control_info" \
  "$src/Control.swift" -o "$dest/xid-file-provider-control"
rm "$control_info"
/usr/bin/plutil -lint "$extension/Info.plist"
