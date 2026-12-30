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

// The final direct upload patch replaces the failure handler up to the
// bookmark function, including its marker. Recognize that exact output on
// a repeated local prebuild without accepting a partially prepared template.
const directUpload = source.includes('XID_DIRECT_SHARE_UPLOAD_V1');
if (directUpload) {
  for (const anchor of ['private func xidPrepareBookmark(', 'return xidAuthorizedShareGroup(',
    'XID_SHARE_HANDOFF_V2', 'XID_ATOMIC_SHARE_PAYLOAD_V3']) {
    assert.equal(source.split(anchor).length, 2, 'Incomplete direct share template: ' + anchor);
  }
}
if(!directUpload && !source.includes('XID_BOOKMARK_HANDOFF_V1')){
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

    // Prefer a copy for standalone sharing. Use the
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


// Prefer a durable shared-container copy.
//
// A successfully written bookmark does not prove that
// the receiving application can resolve it. Keep the
// existing copy handoff as the primary mechanism.

if(!source.includes('XID_SHARE_HANDOFF_V2')){

  source=replace(
    source,
    `    Task {
      if await xidPrepareBookmark(items) {
        openParentApp()
        return
      }

      // Preserve the existing shared-file-copy path
      // if an original bookmark is not available.

      let payload = await Task.detached(`,
    `    // XID_SHARE_HANDOFF_V2
    NSLog("[XIDShare] extension: storage-accessible")

    Task {
      let payload = await Task.detached(`
  );

  source=replace(
    source,
    `      guard !payload.isEmpty else {
        showShareFailure(`,
    `      guard !payload.isEmpty else {

        NSLog("[XIDShare] extension: copy-unavailable")

        if await xidPrepareBookmark(items) {
          NSLog("[XIDShare] extension: bookmark-prepared")
          openParentApp()
          return
        }

        NSLog("[XIDShare] extension: bookmark-unavailable")

        showShareFailure(`
  );

  source=replace(
    source,
    `      guard saveToUserDefaults(payload) else {
        showShareFailure(`,
    `      NSLog("[XIDShare] extension: copy-prepared")

      guard saveToUserDefaults(payload) else {
        NSLog("[XIDShare] extension: shared-payload-write-failed")
        showShareFailure(`
  );

  source=replace(
    source,
    `      // Preserve the existing Expo app handoff.`,
    `      NSLog("[XIDShare] extension: shared-payload-saved")

      // Preserve the existing Expo app handoff.`
  );

  source=replace(
    source,
    `      showShareFailure(
        "Shared app storage is unavailable.`,
    `      NSLog("[XIDShare] extension: shared-storage-unavailable")

      showShareFailure(
        "Shared app storage is unavailable.`
  );

  source=replace(
    source,
    `      showShareFailure("No shareable files were supplied.")`,
    `      NSLog("[XIDShare] extension: input-unavailable")

      showShareFailure("No shareable files were supplied.")`
  );
}



if(!main.includes('XID_SHARE_RECEIVER_DIAGNOSTICS_V1')){

  main=replace(
    main,
    `  private func getSharePayloads(appGroupId: String) -> [SharePayload] {
    let userDefaults = UserDefaults(suiteName: appGroupId)

    guard let data = userDefaults?.data(forKey: SHARE_INTO_DEFAULTS_KEY),
    let rawPayloads = try? JSONDecoder().decode([SharePayload].self, from: data)
    else {
      return []
    }

    return rawPayloads
  }`,
    `  private func getSharePayloads(appGroupId: String) -> [SharePayload] {
    // XID_SHARE_RECEIVER_DIAGNOSTICS_V1

    // A configured identifier is not sufficient.
    // UserDefaults must refer to an accessible group.
    guard FileManager.default.containerURL(
      forSecurityApplicationGroupIdentifier: appGroupId
    ) != nil else {
      NSLog("[XIDShare] app: shared-storage-unavailable")
      return []
    }

    guard let userDefaults = UserDefaults(
      suiteName: appGroupId
    ) else {
      NSLog("[XIDShare] app: shared-defaults-unavailable")
      return []
    }

    guard let data = userDefaults.data(
      forKey: SHARE_INTO_DEFAULTS_KEY
    ) else {
      return []
    }

    guard let rawPayloads = try? JSONDecoder().decode(
      [SharePayload].self,
      from: data
    ) else {
      NSLog("[XIDShare] app: payload-decode-failed")
      return []
    }

    if !rawPayloads.isEmpty {
      NSLog("[XIDShare] app: shared-payload-read")
    }

    return rawPayloads
  }`
  );
}



// Standalone Files and Photos sharing now work with
// correctly embedded App Group entitlement requests.
//
// Use an atomic payload file instead of interpreting
// UserDefaults.synchronize() as a transaction receipt.

if(!source.includes('XID_ATOMIC_SHARE_PAYLOAD_V3')){

  const start=source.indexOf(
    '  private func saveToUserDefaults('
  );

  const end=source.indexOf(
    '  // MARK: - Provider Parsing',
    start
  );

  assert.ok(start>=0&&end>start);

  assert.ok(
    source.slice(start,end).includes(
      'return userDefaults.synchronize()'
    )
  );

  // Keep the existing function name so preceding
  // preparation scripts remain compatible.

  source=source.slice(0,start)+String.raw`
  private func saveToUserDefaults(
    _ payload: [SharePayload]
  ) -> Bool {
    // XID_ATOMIC_SHARE_PAYLOAD_V3

    let manager = FileManager.default

    guard let root = manager.containerURL(
      forSecurityApplicationGroupIdentifier: appGroupId
    ),
    !payload.isEmpty,
    let encoded = try? JSONEncoder().encode(payload),
    encoded.count > 0,
    encoded.count <= 128 * 1024 else {
      return false
    }

    let destination = root.appendingPathComponent(
      "XIDIncomingSharePayload.json"
    )

    let staging = root.appendingPathComponent(
      "xid-share-payload-" + UUID().uuidString
    )

    defer {
      try? manager.removeItem(at: staging)
    }

    do {
      // Do not replace an unconsumed share.
      guard !manager.fileExists(
        atPath: destination.path
      ) else {
        return false
      }

      try encoded.write(
        to: staging,
        options: .atomic
      )

      guard try Data(contentsOf: staging) == encoded else {
        return false
      }

      // Publish only after all metadata was written.
      // moveItem refuses an existing destination.
      try manager.moveItem(
        at: staging,
        to: destination
      )

      NSLog("[XIDShare] extension: atomic-payload-saved")

      return true

    } catch {
      NSLog("[XIDShare] extension: atomic-payload-write-failed")
      return false
    }
  }

`+source.slice(end);

  source=replace(
    source,
    `    // XID_SHARE_HANDOFF_V2
    NSLog("[XIDShare] extension: storage-accessible")`,
    `    // XID_SHARE_HANDOFF_V2

    if let root = FileManager.default.containerURL(
      forSecurityApplicationGroupIdentifier: appGroupId
    ),
    FileManager.default.fileExists(
      atPath: root.appendingPathComponent(
        "XIDIncomingSharePayload.json"
      ).path
    ) {
      showShareFailure(
        "A shared file is already waiting. Open X-Center ID to finish that import first."
      )
      return
    }

    NSLog("[XIDShare] extension: storage-accessible")`
  );
}

if(!main.includes('XID_ATOMIC_SHARE_READER_V3')){

  main=replace(
    main,
    `    // XID_SHARE_RECEIVER_DIAGNOSTICS_V1

    // A configured identifier is not sufficient.
    // UserDefaults must refer to an accessible group.
    guard FileManager.default.containerURL(
      forSecurityApplicationGroupIdentifier: appGroupId
    ) != nil else {`,
    `    // XID_SHARE_RECEIVER_DIAGNOSTICS_V1
    // XID_ATOMIC_SHARE_READER_V3

    let manager = FileManager.default

    guard let root = manager.containerURL(
      forSecurityApplicationGroupIdentifier: appGroupId
    ) else {`
  );

  main=replace(
    main,
    `    guard let userDefaults = UserDefaults(
      suiteName: appGroupId
    ) else {`,
    `    let pending = root.appendingPathComponent(
      "XIDIncomingSharePayload.json"
    )

    if manager.fileExists(atPath: pending.path) {

      guard let values = try? pending.resourceValues(
        forKeys: [
          .isRegularFileKey,
          .isSymbolicLinkKey,
          .fileSizeKey
        ]
      ),
      values.isRegularFile == true,
      values.isSymbolicLink != true,
      let size = values.fileSize,
      size > 0,
      size <= 128 * 1024,
      let data = try? Data(contentsOf: pending),
      data.count == size,
      let payload = try? JSONDecoder().decode(
        [SharePayload].self,
        from: data
      ),
      !payload.isEmpty else {

        NSLog("[XIDShare] app: invalid-atomic-payload")
        return []
      }

      NSLog("[XIDShare] app: atomic-payload-read")

      return payload
    }

    // Compatibility with shares saved by an older
    // installed extension before the app was updated.
    guard let userDefaults = UserDefaults(
      suiteName: appGroupId
    ) else {`
  );

  main=replace(
    main,
    `    Function("clearSharedPayloads") {
      try UserDefaults(suiteName: appGroupId)?.removeObject(forKey: SHARE_INTO_DEFAULTS_KEY)
      try ShareIntoFileStore(appGroupId: appGroupId)?.removeAll()
    }`,
    `    Function("clearSharedPayloads") {
      let group = try appGroupId

      try ShareIntoFileStore(
        appGroupId: group
      )?.removeAll()

      UserDefaults(suiteName: group)?
        .removeObject(forKey: SHARE_INTO_DEFAULTS_KEY)

      if let root = FileManager.default.containerURL(
        forSecurityApplicationGroupIdentifier: group
      ) {
        let pending = root.appendingPathComponent(
          "XIDIncomingSharePayload.json"
        )

        if FileManager.default.fileExists(
          atPath: pending.path
        ) {
          try FileManager.default.removeItem(at: pending)
        }
      }

      NSLog("[XIDShare] app: shared-payload-cleared")
    }`
  );
}

// Preserve the existing best-effort launch mechanism,
// but no longer silently dismiss when it cannot open
// the containing application.

if(!source.includes('XID_SHARE_LAUNCH_FEEDBACK_V1')){

  const start=source.indexOf(
    '  // MARK: - Open main app'
  );

  const end=source.indexOf(
    '  private func close() {',
    start
  );

  assert.ok(start>=0&&end>start);

  const previous=source.slice(start,end);

  assert.ok(previous.includes('func openParentApp()'));
  assert.ok(previous.includes('application.open('));

  source=source.slice(0,start)+String.raw`
  // MARK: - Open main app

  // XID_SHARE_LAUNCH_FEEDBACK_V1

  private var xidLaunchCompleted = false

  @MainActor
  private func xidFinishLaunch(opened: Bool) {
    guard !xidLaunchCompleted else { return }

    xidLaunchCompleted = true

    if opened {
      NSLog("[XIDShare] extension: app-open-acknowledged")
      close()
      return
    }

    NSLog("[XIDShare] extension: manual-open-required")

    let alert = UIAlertController(
      title: "Ready to upload",
      message: "Your file is ready. Open X-Center ID to choose where to save it.",
      preferredStyle: .alert
    )

    alert.addAction(
      UIAlertAction(
        title: "Done",
        style: .default
      ) { _ in
        self.close()
      }
    )

    present(alert, animated: true)
  }

  @MainActor
  func openParentApp() {
    guard let url = URL(
      string: "\(hostAppScheme)://expo-sharing"
    ) else {
      xidFinishLaunch(opened: false)
      return
    }

    var responder: UIResponder? = self

    while let current = responder {

      if let application = current as? UIApplication {

        // Existing Expo best-effort opener.
        // iOS is free to refuse the operation.

        application.open(
          url,
          options: [:]
        ) { [weak self] opened in
          Task { @MainActor in
            self?.xidFinishLaunch(opened: opened)
          }
        }

        // Do not leave the extension spinner running
        // indefinitely if no acknowledgement arrives.

        Task { @MainActor [weak self] in
          try? await Task.sleep(
            nanoseconds: 2_000_000_000
          )

          self?.xidFinishLaunch(opened: false)
        }

        return
      }

      responder = current.next
    }

    xidFinishLaunch(opened: false)
  }

`+source.slice(end);
}


await writeFile(extension,source);
await writeFile(module,main);

console.log(
  'LiveContainer-style dedicated group discovery prepared.'
);

console.log(
  'Copy-first sharing with original bookmark fallback prepared.'
);

console.log(
  'Existing Expo copy fallback retained.'
);
