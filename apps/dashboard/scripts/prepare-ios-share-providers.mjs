import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';

const file=new URL(
  '../node_modules/expo-sharing/plugin/template-files/ios/ShareIntoViewController.swift',
  import.meta.url
);

let source=await readFile(file,'utf8');

const marker='XID_MEDIA_PROVIDER_FALLBACK_V2';

assert.ok(
  source.includes('XID_AUTOMATIC_SHARE_PRESENTATION_V1'),
  'Prepare the existing share presentation first.'
);

if(source.includes(marker)){
  console.log('Photos provider improvements already prepared.');
  process.exit(0);
}

const start=source.indexOf(
  '  private func loadMediaFileRepresentation('
);

const end=source.indexOf(
  '  // MARK: - Handlers',
  start
);

assert.ok(start>=0&&end>start);

const original=source.slice(start,end);

assert.ok(original.includes('provider.loadFileRepresentation('));
assert.ok(original.includes('self.copyAndProcessFile('));

source=source.slice(0,start)+String.raw`
  // XID_MEDIA_PROVIDER_FALLBACK_V2
  private func loadMediaFileRepresentation(
    _ provider: NSItemProvider,
    type: ShareType,
    utType: UTType
  ) async -> SharePayload? {
    // Photos and iCloud can advertise several concrete
    // representations. A failed first representation
    // does not imply the attachment is unavailable.
    let advertised = provider.registeredTypeIdentifiers.filter {
      guard let candidate = UTType($0) else {
        return false
      }

      return candidate.conforms(to: utType) &&
        !candidate.conforms(to: .url)
    }

    var seen = Set<String>()

    var identifiers = Array(
      advertised.filter {
        seen.insert($0).inserted
      }.prefix(7)
    )

    if !identifiers.contains(utType.identifier) {
      identifiers.append(utType.identifier)
    }

    // Preserve the existing first-choice file path.
    // Copy temporary representations before the
    // completion handler returns.
    for identifier in identifiers {
      let result: SharePayload? = await withCheckedContinuation {
        continuation in

        provider.loadFileRepresentation(
          forTypeIdentifier: identifier
        ) { url, _ in
          guard let url, url.isFileURL else {
            continuation.resume(returning: nil)
            return
          }

          let payload = self.copyAndProcessFile(
            url: url,
            type: type,
            preferredType: UTType(identifier)
          )

          continuation.resume(returning: payload)
        }
      }

      if let result {
        return result
      }

      // Files sharing already works. Do not retry
      // additional representations for generic files
      // and audio unnecessarily.
      if type != .image && type != .video {
        return nil
      }
    }

    // Some Photos providers expose an original
    // through an in-place file representation instead.
    // The existing copy helper scopes access and
    // rejects symlinks, directories and oversized files.
    for identifier in identifiers {
      let result: SharePayload? = await withCheckedContinuation {
        continuation in

        provider.loadInPlaceFileRepresentation(
          forTypeIdentifier: identifier
        ) { url, _, _ in
          guard let url, url.isFileURL else {
            continuation.resume(returning: nil)
            return
          }

          let payload = self.copyAndProcessFile(
            url: url,
            type: type,
            preferredType: UTType(identifier)
          )

          continuation.resume(returning: payload)
        }
      }

      if let result {
        return result
      }
    }

    return nil
  }

`+source.slice(end);

// Preserve the existing Data and UIImage fallbacks.
// Pass the advertised media type into the existing URL
// copy fallback so extensionless media receives a
// suitable filename extension when possible.

const old=String.raw`let result = self.copyAndProcessFile(url: url, type: type)`;

const replacement=String.raw`let result = self.copyAndProcessFile(
            url: url,
            type: type,
            preferredType: UTType(identifier)
          )`;

assert.equal(
  source.split(old).length,2,
  'Review the existing provider URL fallback.'
);

source=source.replace(old,replacement);

// Preserve the maximum accepted file size and
// established copy validation.

assert.ok(source.includes('size <= 512 * 1024 * 1024'));
assert.ok(source.includes('values.isSymbolicLink != true'));
assert.ok(source.includes('startAccessingSecurityScopedResource()'));
assert.ok(source.includes('stopAccessingSecurityScopedResource()'));

assert.ok(source.includes('guard saveToUserDefaults(payload) else'));
assert.ok(source.includes('openParentApp()'));
assert.ok(!source.includes('SLComposeServiceViewController'));

await writeFile(file,source);

console.log('Prepared bounded Photos representation fallbacks.');
console.log('Existing Files handoff and composer-free UI preserved.');
