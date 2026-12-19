import ExpoModulesCore
import Foundation
import UIKit
import UniformTypeIdentifiers

private final class IncomingDocumentStore {
  static let shared = IncomingDocumentStore()

  private let lock = NSLock()
  private var pending: [String: String]?
  private var pendingDirectory: URL?
  private var copying = false
  private var expires = Date.distantPast

  private let maximumBytes = 512 * 1024 * 1024
  private let lifetime: TimeInterval = 30 * 60

  private init() {
    // Remove only abandoned copies owned by this receiver.
    // Keep recent files intact.
    let manager = FileManager.default

    guard let cache = manager.urls(
      for: .cachesDirectory,
      in: .userDomainMask
    ).first,
    let items = try? manager.contentsOfDirectory(
      at: cache,
      includingPropertiesForKeys: [
        .contentModificationDateKey,
        .isDirectoryKey,
        .isSymbolicLinkKey
      ]
    ) else { return }

    for item in items {
      let name = item.lastPathComponent
      let prefix = "xid-incoming-"

      guard name.hasPrefix(prefix),
            UUID(uuidString: String(name.dropFirst(prefix.count))) != nil,
            let values = try? item.resourceValues(forKeys: [
              .contentModificationDateKey,
              .isDirectoryKey,
              .isSymbolicLinkKey
            ]),
            values.isDirectory == true,
            values.isSymbolicLink != true,
            let modified = values.contentModificationDate,
            Date().timeIntervalSince(modified) > 3600 else {
        continue
      }

      try? manager.removeItem(at: item)
    }
  }

  func pollSharedBookmark() {
    lock.lock()

    // Expire an abandoned pending handoff before
    // deciding whether a new bookmark can be accepted.
    if !copying && expires < Date() {
      clearLocked()
    }

    let idle = !copying && pending == nil

    lock.unlock()

    guard idle,
      let group = xidAuthorizedShareGroup(
        configured: Bundle.main.object(
          forInfoDictionaryKey: "ExpoShareIntoAppGroupId"
        ) as? String
      ),
      let root = FileManager.default.containerURL(
        forSecurityApplicationGroupIdentifier: group
      ) else { return }

    let manager = FileManager.default

    let pendingURL = root.appendingPathComponent(
      "XIDIncomingBookmark.plist"
    )

    let claim = root.appendingPathComponent(
      "xid-bookmark-claim-" + UUID().uuidString
    )

    // Atomic claim: repeated polling cannot consume the
    // same incoming bookmark twice.

    do {
      try manager.moveItem(
        at: pendingURL,
        to: claim
      )
    } catch { return }

    defer { try? manager.removeItem(at: claim) }

    NSLog("[XIDShare] app: bookmark-claimed")

    guard
      let values = try? claim.resourceValues(forKeys: [
        .isRegularFileKey,
        .isSymbolicLinkKey,
        .fileSizeKey
      ]),
      values.isRegularFile == true,
      values.isSymbolicLink != true,
      let size = values.fileSize,
      size > 0,
      size <= 128 * 1024,
      let data = try? Data(contentsOf: claim),
      data.count == size,
      let decoded = try?
        PropertyListSerialization.propertyList(
          from: data,
          options: [],
          format: nil
        ),
      let record = decoded as? [String: Any],
      let created = record["created"] as? Date,
      Date().timeIntervalSince(created) >= -10,
      Date().timeIntervalSince(created) <= 600,
      let bookmark = record["bookmark"] as? Data,
      !bookmark.isEmpty,
      bookmark.count <= 120 * 1024 else {
        NSLog("[XIDShare] app: invalid-bookmark-record")
        return
      }

    var stale = false

    guard let url = try? URL(
      resolvingBookmarkData: bookmark,
      options: [.withoutUI],
      relativeTo: nil,
      bookmarkDataIsStale: &stale
    ),
    !stale,
    url.isFileURL else {
      NSLog("[XIDShare] app: bookmark-resolution-failed")

      lock.lock()
      if pending == nil && !copying {
        pending = [
          "id": UUID().uuidString,
          "error": "The original shared file is no longer available."
        ]
        expires = Date().addingTimeInterval(lifetime)
      }
      lock.unlock()
      return
    }

    // Existing receiver scopes the original, verifies
    // the file and makes a private bounded copy.

    if receive(url) {
      NSLog("[XIDShare] app: bookmark-receiver-started")
    } else {
      NSLog("[XIDShare] app: bookmark-receiver-busy")
    }
  }

  func current() -> [String: String]? {
    lock.lock()
    defer { lock.unlock() }

    if expires < Date() {
      clearLocked()
    }

    return pending
  }

  private func clearLocked() {
    if let directory = pendingDirectory {
      try? FileManager.default.removeItem(at: directory)
    }

    pending = nil
    pendingDirectory = nil
  }

  func clear(_ identifier: String) {
    lock.lock()
    defer { lock.unlock() }

    guard pending?["id"] == identifier else { return }
    clearLocked()
  }

  func receive(_ source: URL) -> Bool {
    guard source.isFileURL,
          source.host == nil ||
          source.host == "" ||
          source.host == "localhost" else {
      return false
    }

    lock.lock()

    if expires < Date() {
      clearLocked()
    }

    if copying || pending != nil {
      lock.unlock()

      NSLog("[XIDShare] receiver: already-busy")

      return false
    }

    copying = true
    lock.unlock()

    let scoped = source.startAccessingSecurityScopedResource()

    DispatchQueue.global(qos: .userInitiated).async {
      defer {
        if scoped {
          source.stopAccessingSecurityScopedResource()
        }

        self.lock.lock()
        self.copying = false
        self.lock.unlock()
      }

      let identifier = UUID().uuidString
      var destinationDirectory: URL?

      do {
        let manager = FileManager.default

        guard let documents = manager.urls(
          for: .documentDirectory,
          in: .userDomainMask
        ).first,
        let cache = manager.urls(
          for: .cachesDirectory,
          in: .userDomainMask
        ).first else {
          throw CocoaError(.fileReadNoPermission)
        }

        let inbox = documents
          .appendingPathComponent("Inbox", isDirectory: true)
          .standardizedFileURL
          .resolvingSymlinksInPath()

        let original = source.standardizedFileURL
        let canonical = original.resolvingSymlinksInPath()

        guard scoped ||
              canonical.deletingLastPathComponent().path == inbox.path else {

          NSLog("[XIDShare] receiver: source-access-refused")

          throw CocoaError(.fileReadNoPermission)
        }

        let values = try original.resourceValues(forKeys: [
          .isRegularFileKey,
          .isSymbolicLinkKey,
          .fileSizeKey
        ])

        guard values.isRegularFile == true,
              values.isSymbolicLink != true,
              let expectedSize = values.fileSize,
              expectedSize >= 0,
              expectedSize <= self.maximumBytes else {
          throw CocoaError(.fileReadUnknown)
        }

        let name = source.lastPathComponent

        guard !name.isEmpty,
              name != ".",
              name != "..",
              name.count <= 160,
              !name.contains("/"),
              !name.contains("\\"),
              name.rangeOfCharacter(from: .controlCharacters) == nil else {
          throw CocoaError(.fileReadInvalidFileName)
        }

        let available = try cache.resourceValues(
          forKeys: [.volumeAvailableCapacityForImportantUsageKey]
        ).volumeAvailableCapacityForImportantUsage

        guard available.map({
          $0 >= Int64(expectedSize) + 32 * 1024 * 1024
        }) ?? true else {
          throw CocoaError(.fileWriteOutOfSpace)
        }

        let directory = cache.appendingPathComponent(
          "xid-incoming-" + identifier,
          isDirectory: true
        )

        destinationDirectory = directory

        try manager.createDirectory(
          at: directory,
          withIntermediateDirectories: false,
          attributes: [.posixPermissions: 0o700]
        )

        let destination = directory.appendingPathComponent("payload")

        guard manager.createFile(
          atPath: destination.path,
          contents: nil,
          attributes: [.posixPermissions: 0o600]
        ) else {
          throw CocoaError(.fileWriteUnknown)
        }

        let input = try FileHandle(forReadingFrom: canonical)
        defer { try? input.close() }

        let output = try FileHandle(forWritingTo: destination)
        defer { try? output.close() }

        var received = 0

        while let chunk = try input.read(upToCount: 65536),
              !chunk.isEmpty {
          received += chunk.count

          guard received <= expectedSize,
                received <= self.maximumBytes else {
            throw CocoaError(.fileReadUnknown)
          }

          try output.write(contentsOf: chunk)
        }

        guard received == expectedSize else {
          throw CocoaError(.fileReadUnknown)
        }

        try output.synchronize()

        let mime = UTType(
          filenameExtension: source.pathExtension
        )?.preferredMIMEType ?? "application/octet-stream"

        self.lock.lock()

        NSLog("[XIDShare] app: private-copy-ready")

        self.pendingDirectory = directory
        self.pending = [
          "id": identifier,
          "uri": destination.absoluteString,
          "name": name,
          "mime": mime
        ]
        self.expires = Date().addingTimeInterval(self.lifetime)

        self.lock.unlock()

      } catch {
        NSLog("[XIDShare] app: private-copy-failed")

        if let directory = destinationDirectory {
          try? FileManager.default.removeItem(at: directory)
        }

        self.lock.lock()

        self.pending = [
          "id": identifier,
          "error": "The shared document could not be opened safely. Try sharing it through Files or selecting it inside X-Center ID."
        ]
        self.expires = Date().addingTimeInterval(self.lifetime)

        self.lock.unlock()
      }
    }

    return true
  }
}

public final class XIDIncomingDocumentSubscriber:
  ExpoAppDelegateSubscriber {

  public func application(
    _ app: UIApplication,
    open url: URL,
    options: [UIApplication.OpenURLOptionsKey: Any] = [:]
  ) -> Bool {
    // XID_DOCUMENT_DELIVERY_DIAGNOSTICS_V1
    //
    // Log the delivery category, never the URL,
    // filename, bookmark or document content.
    NSLog(
      url.isFileURL
        ? "[XIDShare] delegate: file-url-received"
        : "[XIDShare] delegate: non-file-url-received"
    )

    let accepted =
      IncomingDocumentStore.shared.receive(url)

    if url.isFileURL {
      NSLog(
        accepted
          ? "[XIDShare] delegate: file-url-accepted"
          : "[XIDShare] delegate: file-url-refused"
      )
    }

    return accepted
  }

  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions:
      [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    XIDItemRefresh.register()
    if let url = launchOptions?[.url] as? URL {

      NSLog(
        url.isFileURL
          ? "[XIDShare] cold-launch: file-url-received"
          : "[XIDShare] cold-launch: non-file-url-received"
      )

      if url.isFileURL {
        _ = IncomingDocumentStore.shared.receive(url)
      }
    }

    return true
  }
}


private enum XIDShareCredentialStore {
  private static func location() throws -> URL {
    guard let group = xidAuthorizedShareGroup(
      configured: Bundle.main.object(
        forInfoDictionaryKey: "ExpoShareIntoAppGroupId"
      ) as? String
    ),
    let root = FileManager.default.containerURL(
      forSecurityApplicationGroupIdentifier: group
    ) else {
      throw NSError(
        domain: "XIDShareCredential",
        code: 1
      )
    }

    return root.appendingPathComponent(
      "XIDShareUploadCredential.json",
      isDirectory: false
    )
  }

  static func clear() throws {
    let path = try location()

    if FileManager.default.fileExists(atPath: path.path) {
      try FileManager.default.removeItem(at: path)
    }
  }

  static func read() -> String? {
    guard let path = try? location(),
          let properties = try? path.resourceValues(
            forKeys: [.isRegularFileKey,.isSymbolicLinkKey,.fileSizeKey]
          ),
          properties.isRegularFile == true,
          properties.isSymbolicLink != true,
          let size = properties.fileSize,
          size > 0,
          size <= 4096,
          let data = try? Data(contentsOf: path),
          data.count == size else {
      return nil
    }

    return String(data: data, encoding: .utf8)
  }

  static func write(_ value: String) throws {
    let data = Data(value.utf8)

    guard data.count <= 4096,
          let record = try JSONSerialization.jsonObject(
            with: data
          ) as? [String: Any],
          Set(record.keys) == Set([
            "credential","username","expires"
          ]),
          let credential = record["credential"] as? String,
          credential.range(
            of: "^[A-Za-z0-9_-]{43}$",
            options: .regularExpression
          ) != nil,
          let username = record["username"] as? String,
          !username.isEmpty,
          username.count <= 80,
          let expires = record["expires"] as? Double,
          expires.isFinite,
          expires > Date().timeIntervalSince1970 * 1000 else {
      throw NSError(
        domain: "XIDShareCredential",
        code: 2
      )
    }

    let path = try location()

    try data.write(
      to: path,
      options: [.atomic,.completeFileProtection]
    )

    do {
      try FileManager.default.setAttributes(
        [.posixPermissions: NSNumber(value: 0o600)],
        ofItemAtPath: path.path
      )
    } catch {
      try? FileManager.default.removeItem(at: path)
      throw error
    }
  }
}

public final class XIDIncomingDocumentModule: Module {
  public func definition() -> ModuleDefinition {
    Name("XIDIncomingDocument")

    Function("readShareUploadCredential") {
      XIDShareCredentialStore.read()
    }

    Function("writeShareUploadCredential") { (value: String) in
      try XIDShareCredentialStore.write(value)
    }

    Function("clearShareUploadCredential") {
      try XIDShareCredentialStore.clear()
    }


    Function("getPendingFile") {
      IncomingDocumentStore.shared.pollSharedBookmark()
      return IncomingDocumentStore.shared.current()
    }

    Function("clearPendingFile") { (id: String) in
      IncomingDocumentStore.shared.clear(id)
    }
  }
}
