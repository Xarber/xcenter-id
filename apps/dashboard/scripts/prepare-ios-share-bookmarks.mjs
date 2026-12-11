import assert from 'node:assert/strict';
import {
  readFile,
  writeFile
} from 'node:fs/promises';

const root=new URL('../',import.meta.url);

const helper=await readFile(new URL(
  'modules/xid-file-drop/ios/XIDShareGroup.swift',
  root
),'utf8');

const extension=new URL(
  'node_modules/expo-sharing/plugin/template-files/ios/ShareIntoViewController.swift',
  root
);

const module=new URL(
  'node_modules/expo-sharing/ios/SharingModule.swift',
  root
);

let source=await readFile(extension,'utf8');
let main=await readFile(module,'utf8');

function replace(text,old,next){
  assert.equal(
    text.split(old).length,2,
    'Unexpected Expo source: '+old.slice(0,120)
  );

  return text.replace(old,next);
}

if(!source.includes('XID_BOOKMARK_HANDOFF_V1')){
  assert.ok(
    source.includes('XID_MEDIA_PROVIDER_FALLBACK_V2')
  );

  source=replace(
    source,
    '    return _appGroupId',
    `    return xidAuthorizedShareGroup(
      configured: _appGroupId
    ) ?? _appGroupId`
  );

  const anchor=
    '  private func handleShare() {';

  source=replace(
    source,anchor,
    String.raw`
  // XID_BOOKMARK_HANDOFF_V1

  private func xidPrepareBookmark(
    _ items: [NSExtensionItem]
  ) async -> Bool {
    let providers = items.flatMap {
      $0.attachments ?? []
    }

    guard providers.count == 1,
      let provider = providers.first else {
      return false
    }

    // Existing Files sharing works. Only use the new
    // bookmark route for Photos-style original media.

    let type: UTType

    if provider.hasItemConformingToTypeIdentifier(
      UTType.movie.identifier
    ) {
      type = .movie
    } else if provider.hasItemConformingToTypeIdentifier(
      UTType.image.identifier
    ) {
      type = .image
    } else {
      return false
    }

    guard let root = FileManager.default.containerURL(
      forSecurityApplicationGroupIdentifier: appGroupId
    ) else { return false }

    let identifier =
      provider.registeredTypeIdentifiers.first {
        guard let candidate = UTType($0) else {
          return false
        }

        return candidate.conforms(to: type) &&
          !candidate.conforms(to: .url)
      } ?? type.identifier

    let bookmark: Data? = await withCheckedContinuation {
      continuation in

      provider.loadInPlaceFileRepresentation(
        forTypeIdentifier: identifier
      ) { url, inPlace, _ in

        // Never bookmark a temporary provider copy
        // that is deleted when this callback returns.

        guard inPlace,
          let url,
          url.isFileURL,
          url.startAccessingSecurityScopedResource()
        else {
          continuation.resume(returning: nil)
          return
        }

        defer {
          url.stopAccessingSecurityScopedResource()
        }

        guard let info = try? url.resourceValues(
          forKeys: [
            .isRegularFileKey,
            .isSymbolicLinkKey,
            .fileSizeKey
          ]
        ),
        info.isRegularFile == true,
        info.isSymbolicLink != true,
        let size = info.fileSize,
        size >= 0,
        size <= 512 * 1024 * 1024 else {
          continuation.resume(returning: nil)
          return
        }

        // Same bookmark creation option used by
        // LiveContainer's file handoff.

        let data = try? url.bookmarkData(
          options: URL.BookmarkCreationOptions(
            rawValue: 1 << 11
          ),
          includingResourceValuesForKeys: nil,
          relativeTo: nil
        )

        continuation.resume(returning: data)
      }
    }

    guard let bookmark,
      !bookmark.isEmpty,
      bookmark.count <= 120 * 1024 else {
      return false
    }

    let record: [String: Any] = [
      "bookmark": bookmark,
      "created": Date()
    ]

    guard let data = try?
      PropertyListSerialization.data(
        fromPropertyList: record,
        format: .binary,
        options: 0
      ),
      data.count <= 128 * 1024 else {
      return false
    }

    let destination = root.appendingPathComponent(
      "XIDIncomingBookmark.plist"
    )

    do {
      try data.write(
        to: destination,
        options: .atomic
      )

      return true

    } catch {
      return false
    }
  }

`+anchor
  );

  source=replace(
    source,
    '    Task {\n      let payload = await Task.detached(',
    `    Task {
      if await xidPrepareBookmark(items) {
        openParentApp()
        return
      }

      // Preserve the existing shared-file-copy path
      // if an original bookmark is not available.

      let payload = await Task.detached(`
  );

  source+='\n'+helper+'\n';
}

if(!main.includes('XID_RUNTIME_SHARE_GROUP_V1')){
  main=replace(
    main,
    '      return groupId',
    `      // XID_RUNTIME_SHARE_GROUP_V1
      return xidAuthorizedShareGroup(
        configured: groupId
      ) ?? groupId`
  );

  main+='\n'+helper+'\n';
}

await writeFile(extension,source);
await writeFile(module,main);

console.log(
  'LiveContainer-style dedicated group discovery prepared.'
);

console.log(
  'Original media bookmark handoff prepared.'
);

console.log(
  'Existing Expo copy fallback retained.'
);
