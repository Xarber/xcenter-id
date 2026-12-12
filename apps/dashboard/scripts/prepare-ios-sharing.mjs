import {readFile,writeFile} from 'node:fs/promises';

const file=new URL(
  '../node_modules/expo-sharing/plugin/template-files/ios/ShareIntoViewController.swift',
  import.meta.url
);

let source=await readFile(file,'utf8');

const marker='// XID: prefer Photos file representations';

if(source.includes(marker)){
  console.log('iOS sharing template already prepared.');
  process.exit(0);
}

function replace(old,next,label){
  const count=source.split(old).length-1;

  if(count!==1)
    throw Error(label+': expected one source match, found '+count);

  source=source.replace(old,next);
}

const start=source.indexOf(
  '  private func parseProvider(_ provider: NSItemProvider)'
);

const end=source.indexOf(
  '  // MARK: - Handlers',
  start
);

if(start<0||end<=start)
  throw Error('Unsupported Expo sharing template version.');

source=source.slice(0,start)+String.raw`
  // XID: prefer Photos file representations
  private func parseProvider(
    _ provider: NSItemProvider
  ) async -> SharePayload? {
    // Photos providers can advertise URL representations
    // alongside the actual image or video. Prefer media.
    if provider.hasItemConformingToTypeIdentifier(UTType.movie.identifier) {
      return await handleFile(
        provider,type:.video,utType:.movie
      )
    }

    if provider.hasItemConformingToTypeIdentifier(UTType.image.identifier) {
      return await handleFile(
        provider,type:.image,utType:.image
      )
    }

    if provider.hasItemConformingToTypeIdentifier(UTType.audio.identifier) {
      return await handleFile(
        provider,type:.audio,utType:.audio
      )
    }

    if provider.hasItemConformingToTypeIdentifier(UTType.fileURL.identifier) {
      // Files can provide only a security-scoped URL when several items
      // are selected. Ask for the URL explicitly before trying data.
      let local: SharePayload? = await withCheckedContinuation { continuation in
        provider.loadItem(forTypeIdentifier: UTType.fileURL.identifier, options: nil) { item, _ in
          guard let url = item as? URL, url.isFileURL else {
            continuation.resume(returning: nil)
            return
          }
          continuation.resume(returning: self.copyAndProcessFile(url: url, type: .file))
        }
      }
      if let local { return local }
      return await handleFile(provider,type:.file,utType:.data)
    }

    if provider.hasItemConformingToTypeIdentifier(UTType.pdf.identifier) {
      return await handleFile(provider,type:.file,utType:.pdf)
    }

    if provider.hasItemConformingToTypeIdentifier(UTType.url.identifier) {
      return await handleWebURL(provider)
    }

    if provider.hasItemConformingToTypeIdentifier(UTType.data.identifier) {
      if let payload = await handleFile(
        provider,type:.file,utType:.data
      ) {
        return payload
      }
    }

    if provider.hasItemConformingToTypeIdentifier(UTType.text.identifier) {
      return await handleText(provider)
    }

    return nil
  }

  private func loadMediaFileRepresentation(
    _ provider: NSItemProvider,
    type: ShareType,
    utType: UTType
  ) async -> SharePayload? {
    // Use the advertised concrete format when possible.
    // Avoid requesting a thumbnail or an unrelated URL.
    let identifier = provider.registeredTypeIdentifiers.first {
      guard let candidate = UTType($0) else { return false }

      return candidate.conforms(to: utType) &&
        !candidate.conforms(to: .url)
    } ?? utType.identifier

    return await withCheckedContinuation { continuation in
      provider.loadFileRepresentation(
        forTypeIdentifier: identifier
      ) { url, _ in
        guard let url, url.isFileURL else {
          continuation.resume(returning: nil)
          return
        }

        // The temporary representation is only guaranteed
        // to exist inside this completion handler.
        let result = self.copyAndProcessFile(
          url: url,
          type: type,
          preferredType: UTType(identifier)
        )

        continuation.resume(returning: result)
      }
    }
  }

`+source.slice(end);

replace(
  `  private func handleFile(_ provider: NSItemProvider, type: ShareType, utType: UTType) async -> SharePayload? {
    return await withCheckedContinuation { continuation in`,
  `  private func handleFile(_ provider: NSItemProvider, type: ShareType, utType: UTType) async -> SharePayload? {
    if type == .image || type == .video || type == .audio || type == .file {
      if let payload = await loadMediaFileRepresentation(
        provider, type: type, utType: utType
      ) {
        return payload
      }
    }

    // Preserve the existing fallback for Files, Data and
    // UIImage representations.
    return await withCheckedContinuation { continuation in`,
  'Prefer native media file representation'
);

replace(
  `  private func copyAndProcessFile(url: URL, type: ShareType) -> SharePayload? {
    let fileName = safeShareFileName(url.lastPathComponent, fallback: UUID().uuidString)`,
  `  private func copyAndProcessFile(
    url: URL,
    type: ShareType,
    preferredType: UTType? = nil
  ) -> SharePayload? {
    guard url.isFileURL else { return nil }

    let scoped = url.startAccessingSecurityScopedResource()
    defer {
      if scoped {
        url.stopAccessingSecurityScopedResource()
      }
    }

    guard let values = try? url.resourceValues(forKeys: [
      .isRegularFileKey,
      .isSymbolicLinkKey,
      .fileSizeKey
    ]),
    values.isRegularFile == true,
    values.isSymbolicLink != true,
    let size = values.fileSize,
    size >= 0,
    size <= 512 * 1024 * 1024 else {
      return nil
    }

    var fileName = safeShareFileName(
      url.lastPathComponent,
      fallback: UUID().uuidString
    )

    if URL(fileURLWithPath: fileName).pathExtension.isEmpty,
       let ext = preferredType?.preferredFilenameExtension {
      fileName += "." + ext
    }

    guard fileName.count <= 160,
          fileName.rangeOfCharacter(from: .controlCharacters) == nil else {
      return nil
    }`,
  'Validate copied media and preserve extension'
);

replace(
  `    let size = try? FileManager.default.attributesOfItem(atPath: destinationURL.path)[.size] as? Int`,
  `    let copiedSize = try? FileManager.default.attributesOfItem(
      atPath: destinationURL.path
    )[.size] as? Int

    guard copiedSize == size else {
      try? FileManager.default.removeItem(
        at: destinationURL.deletingLastPathComponent()
      )
      return nil
    }`,
  'Verify shared media copy size'
);

replace(
  `  private func saveDataToAppGroup(data: Data, fileName: String, type: ShareType, mimeType: String?) -> SharePayload? {
    guard let destinationURL`,
  `  private func saveDataToAppGroup(data: Data, fileName: String, type: ShareType, mimeType: String?) -> SharePayload? {
    guard data.count <= 512 * 1024 * 1024 else { return nil }

    guard let destinationURL`,
  'Bound in-memory share representations'
);

replace(
  `        self.extensionContext?.completeRequest(returningItems: nil, completionHandler: nil)
      }
    }
  }`,
  `        // Do not silently dismiss the extension when
        // Photos cannot provide a usable representation.
        let alert = UIAlertController(
          title: "Unable to share",
          message: FileManager.default.containerURL(
            forSecurityApplicationGroupIdentifier: self.appGroupId
          ) == nil
            ? "Shared app storage is unavailable. The app and its share extension must be signed with compatible App Group entitlements."
            : "The shared storage is available, but this attachment could not be copied. Try an original file from Files.",
          preferredStyle: .alert
        )

        alert.addAction(
          UIAlertAction(title: "OK", style: .default) { _ in
            self.extensionContext?.completeRequest(
              returningItems: nil,
              completionHandler: nil
            )
          }
        )

        self.present(alert, animated: true)
      }
    }
  }`,
  'Visible share preparation failure'
);

await writeFile(file,source);

console.log('Prepared iOS Photos sharing template.');
